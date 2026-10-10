/**
 * Form Absensi — /api/absensi/attendance-forms/*
 *
 * Alur:
 *  - Admin/koordinator MEMBUAT form absensi (judul + jadwal buka/tutup).
 *  - Anggota (yang login) mengisi SATU kali: status 'hadir' | 'tidak_hadir' + catatan.
 *  - Admin melihat rekap siapa hadir/tidak & bisa RESET jawaban agar bisa isi ulang.
 *
 * Modul terisolasi: hanya menyentuh tabel absensi_*.
 */

import express from 'express';
import absensiDb from '../../database/absensiDb.js';
import {
  authenticateAbsensi,
  requireAbsensiKoordinator,
  requireAbsensiAdmin,
} from '../../middleware/absensiAuth.js';
import { wibStamp, wibPayload } from '../../utils/wib.js';

const router = express.Router();

const STATUSES = ['hadir', 'tidak_hadir'];

const clean = (v, max = 500) =>
  v === null || v === undefined ? null : String(v).trim().slice(0, max) || null;

/** Parse waktu WIB 'YYYY-MM-DD HH:mm:ss' -> Date (aman bila invalid). */
function parseWib(v) {
  if (!v) return null;
  const d = new Date(String(v).replace(' ', 'T') + '+07:00');
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Apakah form sedang dibuka untuk pengisian (aktif & dalam jendela waktu WIB)? */
function isFormOpen(form) {
  if (!Number(form.is_active)) return false;
  const now = new Date();
  const o = parseWib(form.open_at);
  const c = parseWib(form.close_at);
  if (o && now < o) return false;
  if (c && now > c) return false;
  return true;
}

function decorateForm(row, extra = {}) {
  if (!row) return row;
  return {
    ...row,
    is_active: Number(row.is_active) ? 1 : 0,
    created_at_wib: row.created_at ? wibPayload(row.created_at) : null,
    open_at_wib: row.open_at ? wibPayload(row.open_at) : null,
    close_at_wib: row.close_at ? wibPayload(row.close_at) : null,
    is_open: isFormOpen(row),
    ...extra,
  };
}

/** Hitung ringkasan kehadiran untuk satu form. */
async function formSummary(formId) {
  const row = await absensiDb.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN attendance_status = 'hadir' THEN 1 ELSE 0 END) AS hadir,
      SUM(CASE WHEN attendance_status = 'tidak_hadir' THEN 1 ELSE 0 END) AS tidak_hadir
    FROM absensi_form_responses WHERE form_id = ?
  `).get(formId);
  return {
    total: Number(row?.total || 0),
    hadir: Number(row?.hadir || 0),
    tidak_hadir: Number(row?.tidak_hadir || 0),
  };
}

// GET /api/absensi/attendance-forms — daftar form absensi + ringkasan (staff)
router.get('/', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const rows = await absensiDb.prepare(`
      SELECT * FROM absensi_attendance_forms ORDER BY is_active DESC, id DESC
    `).all();
    const out = [];
    for (const r of rows) out.push(decorateForm(r, { summary: await formSummary(r.id) }));
    res.json({ success: true, data: out, server_time: wibStamp() });
  } catch (err) {
    console.error('[ABSENSI] attendance-forms list error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat form absensi' });
  }
});

// GET /api/absensi/attendance-forms/active — form yang sedang dibuka (untuk anggota)
router.get('/active', authenticateAbsensi, async (req, res) => {
  try {
    const rows = await absensiDb.prepare(`
      SELECT * FROM absensi_attendance_forms ORDER BY id DESC
    `).all();
    const open = rows.filter(isFormOpen);
    const out = [];
    for (const f of open) {
      const mine = await absensiDb.prepare(
        'SELECT attendance_status, note, submitted_at FROM absensi_form_responses WHERE form_id = ? AND user_id = ?'
      ).get(f.id, req.absensiUser.id);
      out.push(decorateForm(f, {
        my_response: mine
          ? { attendance_status: mine.attendance_status, note: mine.note, submitted_at: mine.submitted_at }
          : null,
      }));
    }
    res.json({ success: true, data: out, server_time: wibStamp() });
  } catch (err) {
    console.error('[ABSENSI] attendance-forms active error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat form absensi' });
  }
});

// GET /api/absensi/attendance-forms/:id — detail + rekap + daftar jawaban (staff)
router.get('/:id', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const form = await absensiDb.prepare('SELECT * FROM absensi_attendance_forms WHERE id = ?').get(id);
    if (!form) return res.status(404).json({ success: false, message: 'Form absensi tidak ditemukan' });
    const responses = await absensiDb.prepare(`
      SELECT fr.id, fr.user_id, fr.attendance_status, fr.note, fr.submitted_at, fr.updated_at,
             u.full_name, u.username, u.division, u.company, u.member_type
      FROM absensi_form_responses fr
      JOIN absensi_users u ON u.id = fr.user_id
      WHERE fr.form_id = ?
      ORDER BY fr.submitted_at DESC
    `).all(id);
    res.json({
      success: true,
      data: { form: decorateForm(form, { summary: await formSummary(id) }), responses },
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] attendance-form detail error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat detail form absensi' });
  }
});

// POST /api/absensi/attendance-forms — buat form absensi (staff)
router.post('/', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const title = clean(req.body?.title, 200);
    if (!title) return res.status(400).json({ success: false, message: 'Judul form wajib diisi' });
    const description = clean(req.body?.description, 2000);
    const open_at = clean(req.body?.open_at, 40);
    const close_at = clean(req.body?.close_at, 40);
    const is_active = req.body?.is_active === false ? 0 : 1;

    const o = parseWib(open_at);
    const c = parseWib(close_at);
    if (o && c && c < o) {
      return res.status(400).json({ success: false, message: 'Waktu tutup harus setelah waktu buka' });
    }

    const now = wibStamp();
    const result = await absensiDb.prepare(`
      INSERT INTO absensi_attendance_forms (title, description, open_at, close_at, is_active, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(title, description, open_at, close_at, is_active, req.absensiUser.id, now.datetime, now.datetime);

    const created = await absensiDb.prepare('SELECT * FROM absensi_attendance_forms WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ success: true, message: 'Form absensi dibuat', data: decorateForm(created) });
  } catch (err) {
    console.error('[ABSENSI] attendance-form create error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat form absensi' });
  }
});

// PUT /api/absensi/attendance-forms/:id — ubah form (staff)
router.put('/:id', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_attendance_forms WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Form absensi tidak ditemukan' });

    const title = clean(req.body?.title ?? existing.title, 200);
    const description = req.body?.description === undefined ? existing.description : clean(req.body?.description, 2000);
    const open_at = req.body?.open_at === undefined ? existing.open_at : clean(req.body?.open_at, 40);
    const close_at = req.body?.close_at === undefined ? existing.close_at : clean(req.body?.close_at, 40);
    const is_active = req.body?.is_active === undefined ? existing.is_active : (req.body?.is_active ? 1 : 0);

    const o = parseWib(open_at);
    const c = parseWib(close_at);
    if (o && c && c < o) {
      return res.status(400).json({ success: false, message: 'Waktu tutup harus setelah waktu buka' });
    }

    const now = wibStamp();
    await absensiDb.prepare(`
      UPDATE absensi_attendance_forms
      SET title = ?, description = ?, open_at = ?, close_at = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(title, description, open_at, close_at, is_active, now.datetime, id);

    const updated = await absensiDb.prepare('SELECT * FROM absensi_attendance_forms WHERE id = ?').get(id);
    res.json({ success: true, message: 'Form absensi diperbarui', data: decorateForm(updated) });
  } catch (err) {
    console.error('[ABSENSI] attendance-form update error:', err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui form absensi' });
  }
});

// POST /api/absensi/attendance-forms/:id/toggle — buka/tutup form (staff)
router.post('/:id/toggle', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_attendance_forms WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Form absensi tidak ditemukan' });
    const next = Number(existing.is_active) ? 0 : 1;
    await absensiDb.prepare('UPDATE absensi_attendance_forms SET is_active = ?, updated_at = ? WHERE id = ?')
      .run(next, wibStamp().datetime, id);
    res.json({ success: true, message: next ? 'Form dibuka' : 'Form ditutup', data: { id, is_active: next } });
  } catch (err) {
    console.error('[ABSENSI] attendance-form toggle error:', err);
    res.status(500).json({ success: false, message: 'Gagal mengubah status form' });
  }
});

// POST /api/absensi/attendance-forms/:id/submit — anggota isi/konfirmasi kehadiran (sekali)
router.post('/:id/submit', authenticateAbsensi, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const form = await absensiDb.prepare('SELECT * FROM absensi_attendance_forms WHERE id = ?').get(id);
    if (!form) return res.status(404).json({ success: false, message: 'Form absensi tidak ditemukan' });
    if (!isFormOpen(form)) {
      return res.status(400).json({ success: false, message: 'Form absensi sedang tidak dibuka' });
    }

    const status = String(req.body?.attendance_status || '').trim().toLowerCase();
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Status kehadiran tidak valid (hadir / tidak_hadir)' });
    }
    const note = clean(req.body?.note, 1000);

    const user = await absensiDb.prepare('SELECT id, is_active FROM absensi_users WHERE id = ?').get(req.absensiUser.id);
    if (!user) return res.status(404).json({ success: false, message: 'Akun tidak ditemukan' });
    if (!Number(user.is_active)) return res.status(403).json({ success: false, message: 'Akun dinonaktifkan' });

    const existing = await absensiDb.prepare('SELECT id FROM absensi_form_responses WHERE form_id = ? AND user_id = ?')
      .get(id, req.absensiUser.id);
    if (existing) {
      return res.status(400).json({
        success: false,
        status: 'already_submitted',
        message: 'Kamu sudah mengisi form ini. Hubungi admin bila perlu mengubah.',
      });
    }

    const now = wibStamp();
    await absensiDb.prepare(`
      INSERT INTO absensi_form_responses (form_id, user_id, attendance_status, note, submitted_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, req.absensiUser.id, status, note, now.datetime, now.datetime);

    res.status(201).json({
      success: true,
      message: status === 'hadir' ? 'Konfirmasi kehadiran tersimpan' : 'Konfirmasi tidak hadir tersimpan',
      data: { form_id: id, attendance_status: status, note, submitted_at: now.datetime },
    });
  } catch (err) {
    console.error('[ABSENSI] attendance-form submit error:', err);
    res.status(500).json({ success: false, message: 'Gagal menyimpan konfirmasi kehadiran' });
  }
});

// GET /api/absensi/attendance-forms/:id/my — status pengisian user ini
router.get('/:id/my', authenticateAbsensi, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const row = await absensiDb.prepare(
      'SELECT attendance_status, note, submitted_at, updated_at FROM absensi_form_responses WHERE form_id = ? AND user_id = ?'
    ).get(id, req.absensiUser.id);
    res.json({ success: true, data: row || null });
  } catch (err) {
    console.error('[ABSENSI] attendance-form my error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat status pengisian' });
  }
});

// POST /api/absensi/attendance-forms/:id/reset/:userId — reset jawaban agar bisa isi ulang (staff)
router.post('/:id/reset/:userId', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const userId = parseInt(req.params.userId, 10);
    const form = await absensiDb.prepare('SELECT id FROM absensi_attendance_forms WHERE id = ?').get(id);
    if (!form) return res.status(404).json({ success: false, message: 'Form absensi tidak ditemukan' });
    const result = await absensiDb.prepare('DELETE FROM absensi_form_responses WHERE form_id = ? AND user_id = ?').run(id, userId);
    res.json({ success: true, message: 'Jawaban direset, anggota bisa mengisi ulang', data: { deleted: result.changes || 0 } });
  } catch (err) {
    console.error('[ABSENSI] attendance-form reset error:', err);
    res.status(500).json({ success: false, message: 'Gagal mereset jawaban' });
  }
});

// DELETE /api/absensi/attendance-forms/:id — hapus form beserta jawabannya (admin)
router.delete('/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT id FROM absensi_attendance_forms WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Form absensi tidak ditemukan' });
    await absensiDb.batch([
      { sql: 'DELETE FROM absensi_form_responses WHERE form_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_attendance_forms WHERE id = ?', args: [id] },
    ]);
    res.json({ success: true, message: 'Form absensi dan jawabannya dihapus' });
  } catch (err) {
    console.error('[ABSENSI] attendance-form delete error:', err);
    res.status(500).json({ success: false, message: 'Gagal menghapus form absensi' });
  }
});

export default router;
