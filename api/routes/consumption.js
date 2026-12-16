import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin, requireOfficer, requireUsher } from '../middleware/auth.js';
import { sanitizeAll } from '../middleware/validator.js';
import { decodeHtml } from '../utils/entities.js';
import { toBool } from '../utils/coerce.js';

const router = express.Router();

/**
 * ============ KONSUMSI ============
 *
 * Alur (barcode = barcode tiket yang sama seperti saat check-in):
 *   1. Peserta scan barcode saat	check-in (sudah ada di /checkin).
 *   2. Admin MENDAFTARKAN barcode yang sudah discan ke sebuah "sesi konsumsi"
 *      -> baris status 'ready' di consumption_entries.
 *   3. Saat pengambilan, usher scan barcode yang sama -> status jadi 'consumed'.
 *      Setelah itu barcode TIDAK bisa discan lagi untuk sesi tersebut.
 *   4. Semua pengambilan tercatat di consumption_entries untuk laporan.
 *
 * Sesi berbeda (mis. makan siang vs snack sore) memakai daftar terpisah, jadi
 * satu barcode bisa dipakai lebih dari sekali jika memang diizinkan.
 */

const clean = (v, max = 200) =>
  v === null || v === undefined ? null : String(v).trim().slice(0, max) || null;

/** Angka non-null (COUNT/SUM dari SQLite bisa null saat tabel kosong). */
const num = (v) => Number(v || 0);

/** Hitung ringkasan daftar (terdaftar / sudah diambil) untuk satu sesi. */
async function sessionSummary(sessionId) {
  const row = await db.prepare(`
    SELECT COUNT(*) as registered,
           SUM(CASE WHEN status = 'consumed' THEN 1 ELSE 0 END) as consumed
    FROM consumption_entries WHERE session_id = ?
  `).get(sessionId);
  const registered = num(row?.registered);
  const consumed = num(row?.consumed);
  return { registered, consumed, pending: registered - consumed };
}

/**
 * Resolve kode barcode -> tiket + nama peserta.
 * Sama seperti checkin: cek event_tickets dulu, lalu fallback ke registrations
 * (data lama / pendaftaran yang gagal membuat baris tiket).
 */
async function resolveTicket(code, eventId) {
  const ticket = await db.prepare('SELECT * FROM event_tickets WHERE ticket_code = ?').get(code);
  const registration = ticket
    ? await db.prepare('SELECT * FROM registrations WHERE id = ?').get(ticket.registration_id)
    : await db.prepare('SELECT * FROM registrations WHERE ticket_code = ?').get(code);

  if (!registration) return { error: 'invalid' };
  if (Number(registration.event_id) !== Number(eventId)) return { error: 'wrong_event' };

  let total = Number(registration.ticket_count) || 1;
  const cnt = await db.prepare(
    'SELECT COUNT(*) as c FROM event_tickets WHERE registration_id = ?'
  ).get(registration.id);
  if (num(cnt?.c)) total = num(cnt.c);

  return { ticket, registration, ticketNo: ticket?.ticket_no ?? 1, ticketCount: total };
}

// GET /api/consumption/sessions?event_id= - daftar sesi + ringkasan
router.get('/sessions', authenticateToken, requireUsher, async (req, res) => {
  try {
    const { event_id } = req.query;
    if (!event_id) return res.status(400).json({ success: false, message: 'event_id wajib diisi' });

    const sessions = await db.prepare(`
      SELECT s.* FROM consumption_sessions s
      WHERE s.event_id = ?
      ORDER BY s.status ASC, s.created_at DESC
    `).all(event_id);

    const out = [];
    for (const s of sessions) {
      out.push({ ...s, summary: await sessionSummary(s.id) });
    }
    res.json({ success: true, data: out });
  } catch (err) {
    console.error('Consumption sessions error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/consumption/sessions - Admin: buat sesi konsumsi baru
router.post('/sessions', authenticateToken, requireAdmin, sanitizeAll, async (req, res) => {
  try {
    const event_id = req.body?.event_id;
    const name = clean(req.body?.name, 100);
    if (!event_id) return res.status(400).json({ success: false, message: 'Event wajib dipilih' });
    if (!name) return res.status(400).json({ success: false, message: 'Nama sesi wajib diisi' });

    const event = await db.prepare('SELECT id FROM events WHERE id = ?').get(event_id);
    if (!event) return res.status(404).json({ success: false, message: 'Event tidak ditemukan' });

    const result = await db.prepare(`
      INSERT INTO consumption_sessions (event_id, name, description, status, created_by)
      VALUES (?, ?, ?, 'open', ?)
    `).run(event_id, name, clean(req.body?.description, 300), req.user?.id || null);

    res.status(201).json({
      success: true,
      message: 'Sesi konsumsi dibuat',
      data: { id: result.lastInsertRowid, name },
    });
  } catch (err) {
    console.error('Consumption session create error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// PATCH /api/consumption/sessions/:id - Admin: ubah nama / buka-tutup sesi
router.patch('/sessions/:id', authenticateToken, requireAdmin, sanitizeAll, async (req, res) => {
  try {
    const { id } = req.params;
    const session = await db.prepare('SELECT * FROM consumption_sessions WHERE id = ?').get(id);
    if (!session) return res.status(404).json({ success: false, message: 'Sesi tidak ditemukan' });

    const sets = [], values = [];
    if (req.body?.name !== undefined) {
      const name = clean(req.body.name, 100);
      if (!name) return res.status(400).json({ success: false, message: 'Nama sesi wajib diisi' });
      sets.push('name = ?'); values.push(name);
    }
    if (req.body?.description !== undefined) {
      sets.push('description = ?'); values.push(clean(req.body.description, 300));
    }
    if (req.body?.status !== undefined) {
      const status = req.body.status === 'open' ? 'open' : 'closed';
      sets.push('status = ?'); values.push(status);
    }
    if (!sets.length) return res.status(400).json({ success: false, message: 'Tidak ada perubahan' });

    sets.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);
    await db.prepare(`UPDATE consumption_sessions SET ${sets.join(', ')} WHERE id = ?`).run(...values);

    const updated = await db.prepare('SELECT * FROM consumption_sessions WHERE id = ?').get(id);
    res.json({ success: true, message: 'Sesi diperbarui', data: updated });
  } catch (err) {
    console.error('Consumption session update error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// DELETE /api/consumption/sessions/:id - Admin: hapus sesi + daftar barcode-nya
// GET /api/consumption/sessions/:id/entries - daftar barcode di list konsumsi
router.get('/sessions/:id/entries', authenticateToken, requireOfficer, async (req, res) => {
  try {
    const { id } = req.params;
    const session = await db.prepare('SELECT * FROM consumption_sessions WHERE id = ?').get(id);
    if (!session) return res.status(404).json({ success: false, message: 'Sesi tidak ditemukan' });

    const entries = await db.prepare(`
      SELECT ce.*, u.full_name as consumed_by_name
      FROM consumption_entries ce
      LEFT JOIN users u ON ce.consumed_by = u.id
      WHERE ce.session_id = ?
      ORDER BY ce.status ASC, ce.attendee_name ASC
    `).all(id);

    res.json({
      success: true,
      data: {
        session,
        summary: await sessionSummary(id),
        entries: entries.map(e => ({
          ...e,
          attendee_name: decodeHtml(e.attendee_name),
        })),
      },
    });
  } catch (err) {
    console.error('Consumption entries error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/consumption/sessions/:id/register - Admin: daftarkan barcode ke list
// Body: { codes: ['PKAG-...', ...], only_checked_in?: boolean }
// - Mendaftarkan barcode yang SUDAH di-scan saat check-in (alur utama).
// - `only_checked_in: false` untuk mendaftarkan siapa pun yang punya tiket valid.
router.post('/sessions/:id/register', authenticateToken, requireAdmin, sanitizeAll, async (req, res) => {
  try {
    const { id } = req.params;
    const session = await db.prepare('SELECT * FROM consumption_sessions WHERE id = ?').get(id);
    if (!session) return res.status(404).json({ success: false, message: 'Sesi tidak ditemukan' });

    if (session.status !== 'open') {
      return res.status(400).json({ success: false, message: 'Sesi sudah ditutup, tidak bisa menambah barcode' });
    }

    const codes = Array.isArray(req.body?.codes) ? req.body.codes : [];
    const onlyCheckedIn = toBool(req.body?.only_checked_in, true);
    if (!codes.length) return res.status(400).json({ success: false, message: 'Tidak ada barcode untuk didaftarkan' });

    const added = [], skipped = [];
    const stmts = [];

    for (const raw of codes.slice(0, 500)) {
      const code = clean(raw, 60);
      if (!code) continue;
      const norm = code.toUpperCase();

      const dup = await db.prepare(
        'SELECT id FROM consumption_entries WHERE session_id = ? AND ticket_code = ?'
      ).get(id, norm);
      if (dup) { skipped.push({ code: norm, reason: 'sudah terdaftar' }); continue; }

      const found = await resolveTicket(norm, session.event_id);
      if (found.error === 'invalid') { skipped.push({ code: norm, reason: 'barcode tidak dikenal' }); continue; }
      if (found.error === 'wrong_event') { skipped.push({ code: norm, reason: 'barcode event lain' }); continue; }

      // Aturan alur: default hanya barcode yang SUDAH scan kehadiran.
      if (onlyCheckedIn) {
        const checked = found.ticket
          ? found.ticket.check_in_status === 'checked_in'
          : found.registration.check_in_status === 'checked_in';
        if (!checked) { skipped.push({ code: norm, reason: 'belum scan kehadiran' }); continue; }
      }

      stmts.push({
        sql: `INSERT INTO consumption_entries (session_id, event_id, ticket_id, ticket_code, attendee_name, status, created_by)
              VALUES (?, ?, ?, ?, ?, 'ready', ?)`,
        args: [id, session.event_id, found.ticket?.id || null, norm,
          found.registration.full_name, req.user?.id || null],
      });
      added.push({ code: norm, name: found.registration.full_name });
    }

    if (stmts.length) await db.batch(stmts, 'write');

    res.json({
      success: true,
      message: `${added.length} barcode didaftarkan${skipped.length ? `, ${skipped.length} dilewati` : ''}`,
      data: { added: added.length, skipped, summary: await sessionSummary(id) },
    });
  } catch (err) {
    console.error('Consumption register error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// DELETE /api/consumption/sessions/:id/entries/:entryId - Admin: keluarkan barcode dari list
router.delete('/sessions/:id/entries/:entryId', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id, entryId } = req.params;
    const entry = await db.prepare(
      'SELECT * FROM consumption_entries WHERE id = ? AND session_id = ?'
    ).get(entryId, id);
    if (!entry) return res.status(404).json({ success: false, message: 'Barcode tidak ada di daftar ini' });

    await db.prepare('DELETE FROM consumption_entries WHERE id = ?').run(entryId);
    res.json({ success: true, message: 'Barcode dikeluarkan dari daftar', data: { summary: await sessionSummary(id) } });
  } catch (err) {
    console.error('Consumption entry delete error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/consumption/sessions/:id/scan - Officer/Usher: ambil konsumsi
// Ini step "disable to scan": setelah berhasil, barcode yang sama akan
// ditolak untuk sesi ini (tetap boleh untuk sesi lain).
router.post('/sessions/:id/scan', authenticateToken, requireUsher, sanitizeAll, async (req, res) => {
  try {
    const { id } = req.params;
    const code = clean(req.body?.code, 60);
    if (!code) return res.status(400).json({ success: false, message: 'Kode barcode wajib diisi' });

    const session = await db.prepare('SELECT * FROM consumption_sessions WHERE id = ?').get(id);
    if (!session) {
      return res.status(404).json({ success: false, message: 'Sesi konsumsi tidak ditemukan', status: 'invalid' });
    }
    if (session.status !== 'open') {
      return res.status(400).json({ success: false, message: 'Sesi konsumsi sudah ditutup', status: 'closed' });
    }

    // Scan konsumsi bisa dimatikan per event dari pengaturan event.
    const ev = await db.prepare('SELECT consumption_enabled FROM events WHERE id = ?').get(session.event_id);
    if (ev && Number(ev.consumption_enabled) === 0) {
      return res.status(403).json({ success: false, message: 'Scan konsumsi tidak diaktifkan untuk event ini', status: 'disabled' });
    }

    const norm = code.toUpperCase();
    const entry = await db.prepare(
      'SELECT * FROM consumption_entries WHERE session_id = ? AND ticket_code = ?'
    ).get(id, norm);

    // Belum didaftarkan admin ke list konsumsi ini.
    if (!entry) {
      const known = await db.prepare(
        'SELECT s.name FROM consumption_entries ce JOIN consumption_sessions s ON s.id = ce.session_id WHERE ce.ticket_code = ? AND ce.event_id = ?'
      ).get(norm, session.event_id);
      return res.status(404).json({
        success: false,
        message: known
          ? 'Barcode terdaftar di sesi lain, bukan sesi ini'
          : 'Barcode belum didaftarkan untuk konsumsi',
        status: 'not_registered',
      });
    }

    // Sudah diambil -> barcode dimatikan untuk sesi ini.
    if (entry.status === 'consumed') {
      return res.status(400).json({
        success: false,
        message: `Konsumsi ${session.name} sudah pernah diambil`,
        status: 'already_consumed',
        consumed_at: entry.consumed_at,
        data: { full_name: decodeHtml(entry.attendee_name), ticket_code: entry.ticket_code },
      });
    }

    const now = new Date().toISOString();
    await db.prepare(`
      UPDATE consumption_entries
      SET status = 'consumed', consumed_at = ?, consumed_by = ?
      WHERE id = ? AND status = 'ready'
    `).run(now, req.user.id, entry.id);

    const found = await resolveTicket(norm, session.event_id);

    res.json({
      success: true,
      message: 'Konsumsi tercatat',
      status: 'success',
      data: {
        full_name: decodeHtml(entry.attendee_name),
        ticket_code: entry.ticket_code,
        session_name: session.name,
        consumed_at: now,
        ticket_no: found.ticketNo ?? null,
        ticket_count: found.ticketCount ?? null,
        summary: await sessionSummary(id),
      },
    });
  } catch (err) {
    console.error('Consumption scan error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/consumption/sessions/:id/export - Admin: CSV data pengambilan
router.get('/sessions/:id/export', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const session = await db.prepare('SELECT * FROM consumption_sessions WHERE id = ?').get(id);
    if (!session) return res.status(404).json({ success: false, message: 'Sesi tidak ditemukan' });

    const rows = await db.prepare(`
      SELECT ce.ticket_code, ce.attendee_name, ce.status, ce.consumed_at, u.full_name as consumed_by_name
      FROM consumption_entries ce
      LEFT JOIN users u ON ce.consumed_by = u.id
      WHERE ce.session_id = ?
      ORDER BY ce.attendee_name ASC
    `).all(id);

    const headers = ['Kode Tiket', 'Nama', 'Status', 'Waktu Pengambilan', 'Dicatat Oleh'];
    const csv = [
      headers.join(','),
      ...rows.map(r => [
        r.ticket_code,
        r.attendee_name || '-',
        r.status === 'consumed' ? 'Diambil' : 'Belum diambil',
        r.consumed_at || '-',
        r.consumed_by_name || '-',
      ].map(v => `"${String(v ?? '')}"`).join(',')),
    ].join('\n');

    const safe = String(session.name).replace(/\s+/g, '-');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="konsumsi-${safe}.csv"`);
    res.send('\uFEFF' + csv);
  } catch (err) {
    console.error('Consumption export error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// DELETE /api/consumption/sessions/:id - Admin: hapus sesi + daftar barcode-nya
router.delete('/sessions/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const session = await db.prepare('SELECT id FROM consumption_sessions WHERE id = ?').get(id);
    if (!session) return res.status(404).json({ success: false, message: 'Sesi tidak ditemukan' });

    // consumption_entries sudah ON DELETE CASCADE, tapi dihapus eksplisit
    // agar tidak bergantung pada aktifnya foreign_keys di koneksi.
    await db.batch([
      { sql: 'DELETE FROM consumption_entries WHERE session_id = ?', args: [id] },
      { sql: 'DELETE FROM consumption_sessions WHERE id = ?', args: [id] },
    ]);
    res.json({ success: true, message: 'Sesi konsumsi dihapus' });
  } catch (err) {
    console.error('Consumption session delete error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;