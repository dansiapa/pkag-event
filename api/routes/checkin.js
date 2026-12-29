import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireOfficer, requireUsher } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';
import { decodeHtml } from '../utils/entities.js';
import { isNatalRegistration } from '../utils/natal.js';
import { checkinState } from '../utils/capacity.js';

const router = express.Router();

// Helper: cari tiket + data pemiliknya.
// Cek `event_tickets` dulu (kode per-tiket), lalu fallback ke kode utama pada
// `registrations` untuk data lama yang belum punya baris tiket.
async function findTicketWithRegistration(code) {
  const ticket = await db.prepare('SELECT * FROM event_tickets WHERE ticket_code = ?').get(code);
  const registration = ticket
    ? await db.prepare(`
        SELECT r.*, e.name_id, e.name_en, e.event_date
        FROM registrations r
        JOIN events e ON r.event_id = e.id
        WHERE r.id = ?
      `).get(ticket.registration_id)
    : await db.prepare(`
        SELECT r.*, e.name_id, e.name_en, e.event_date
        FROM registrations r
        JOIN events e ON r.event_id = e.id
        WHERE r.ticket_code = ?
      `).get(code);

  if (!registration) return null;

  // Jumlah tiket pada pendaftaran (untuk label "Tiket 1 dari 4").
  let total = Number(registration.ticket_count) || 1;
  if (!ticket) {
    const n = await db.prepare(
      'SELECT COUNT(*) as c FROM event_tickets WHERE registration_id = ?'
    ).get(registration.id);
    if (n?.c) total = n.c;
  }
  return { ticket: ticket || null, registration, total };
}

/** Nama yang tersimpan ter-escape HTML oleh sanitizer — kembalikan apa adanya. */
const plain = (v) => (v == null ? v : decodeHtml(v));

/** Tolak check-in bila admin menutup check-in / waktunya sudah lewat. null = boleh. */
async function checkinClosedResponse(eventId) {
  const ev = await db.prepare('SELECT checkin_open, checkin_until FROM events WHERE id = ?').get(eventId);
  const st = checkinState(ev);
  if (st.open) return null;
  const wib = (iso) => new Date(iso).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }) + ' WIB';
  return {
    success: false,
    status: 'checkin_closed',
    message: st.reason === 'expired'
      ? `Check-in sudah ditutup sejak ${wib(st.until)}`
      : 'Check-in sedang ditutup oleh panitia',
  };
}

// GET /api/checkin/lookup/:eventId/:code?session_id= - Usher: buka satu QR
// Mengembalikan pendaftaran + SEMUA tiket/peserta di dalamnya (Natal: 1 QR = s/d 5 orang)
// beserta status check-in (dan status konsumsi bila session_id diisi), supaya usher
// bisa check-in per orang. Tidak mengubah data apa pun.
router.get('/lookup/:eventId/:code',
  authenticateToken,
  requireUsher,
  validators.ticketCode,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { eventId, code } = req.params;
      const found = await findTicketWithRegistration(code);
      if (!found) {
        return res.status(404).json({ success: false, message: 'Tiket tidak ditemukan', status: 'invalid' });
      }
      const { registration: r } = found;
      if (r.event_id !== parseInt(eventId)) {
        return res.status(400).json({
          success: false,
          message: `Tiket bukan untuk event ini (${plain(r.name_id || r.name_en)})`,
          status: 'wrong_event',
        });
      }
      if (r.status === 'cancelled') {
        return res.status(400).json({ success: false, message: 'Tiket sudah dibatalkan', status: 'cancelled' });
      }

      const event = await db.prepare('SELECT event_concept, natal_anak_enabled FROM events WHERE id = ?').get(r.event_id);

      let tickets = await db.prepare(`
        SELECT ticket_code, ticket_no, attendee_name, category, relation, age,
               status, check_in_status, checked_in_at
        FROM event_tickets
        WHERE registration_id = ? AND status != 'cancelled'
        ORDER BY ticket_no
      `).all(r.id);
      // Data lama tanpa baris tiket: anggap satu tiket atas nama pendaftar.
      if (!tickets.length) {
        tickets = [{
          ticket_code: r.ticket_code, ticket_no: 1, attendee_name: r.full_name, category: null,
          relation: null, age: null, status: r.status, check_in_status: r.check_in_status,
          checked_in_at: r.checked_in_at,
        }];
      }

      // Status konsumsi per tiket untuk sesi yang dipilih usher.
      const sessionId = req.query.session_id ? parseInt(req.query.session_id) : null;
      const consumption = {};
      if (sessionId) {
        const codes = tickets.map(t => t.ticket_code);
        const rows = await db.prepare(`
          SELECT ticket_code, status, consumed_at FROM consumption_entries
          WHERE session_id = ? AND ticket_code IN (${codes.map(() => '?').join(',')})
        `).all(sessionId, ...codes);
        rows.forEach(row => { consumption[row.ticket_code] = row; });
      }

      res.json({
        success: true,
        data: {
          scanned_code: code,
          natal: isNatalRegistration(event || {}),
          registration: {
            ticket_code: r.ticket_code,
            full_name: plain(r.full_name),
            email: r.email,
            organization: plain(r.organization),
            division: plain(r.division),
          },
          tickets: tickets.map(t => ({
            ticket_code: t.ticket_code,
            ticket_no: t.ticket_no,
            attendee_name: plain(t.attendee_name),
            category: t.category,
            relation: plain(t.relation),
            age: t.age,
            check_in_status: t.check_in_status,
            checked_in_at: t.checked_in_at,
            // null = belum didaftarkan admin ke sesi konsumsi ini
            consumption: sessionId ? (consumption[t.ticket_code]?.status || null) : undefined,
          })),
        },
      });
    } catch (err) {
      console.error('Check-in lookup error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// GET /api/checkin/search/:eventId?q= - Usher: cari pendaftaran (input manual)
// berdasarkan nama pendaftar, nama peserta, email, atau kode tiket.
router.get('/search/:eventId', authenticateToken, requireUsher, async (req, res) => {
  try {
    const eventId = parseInt(req.params.eventId);
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (!eventId || q.length < 2) return res.json({ success: true, data: [] });
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

    const rows = await db.prepare(`
      SELECT r.ticket_code, r.full_name, r.email, r.ticket_count,
        (SELECT COUNT(*) FROM event_tickets t WHERE t.registration_id = r.id AND t.status != 'cancelled') AS n_tickets,
        (SELECT COUNT(*) FROM event_tickets t WHERE t.registration_id = r.id AND t.check_in_status = 'checked_in') AS n_checked
      FROM registrations r
      WHERE r.event_id = ? AND r.status = 'confirmed' AND (
        r.full_name LIKE ? ESCAPE '\\' OR r.email LIKE ? ESCAPE '\\' OR r.ticket_code LIKE ? ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM event_tickets t
          WHERE t.registration_id = r.id
            AND (t.attendee_name LIKE ? ESCAPE '\\' OR t.ticket_code LIKE ? ESCAPE '\\')
        )
      )
      ORDER BY r.full_name
      LIMIT 20
    `).all(eventId, like, like, like, like, like);

    res.json({
      success: true,
      data: rows.map(r => ({
        ticket_code: r.ticket_code,
        full_name: plain(r.full_name),
        email: r.email,
        tickets: Number(r.n_tickets) || Number(r.ticket_count) || 1,
        checked_in: Number(r.n_checked) || 0,
      })),
    });
  } catch (err) {
    console.error('Check-in search error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/checkin/:eventId/:code - Admin/Officer/Usher: Check in by ticket code for specific event
router.post('/:eventId/:code',
  authenticateToken,
  requireUsher,
  validators.ticketCode,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { eventId, code } = req.params;
      
      const found = await findTicketWithRegistration(code);
      
      if (!found) {
        return res.status(404).json({
          success: false,
          message: 'Tiket tidak ditemukan',
          status: 'invalid'
        });
      }
      
      const { ticket, registration, total } = found;
      const ticketNo = ticket?.ticket_no ?? 1;
      
      // Check if ticket belongs to selected event
      if (registration.event_id !== parseInt(eventId)) {
        return res.status(400).json({
          success: false,
          message: 'Tiket bukan untuk event ini',
          status: 'wrong_event',
          data: {
            full_name: registration.full_name,
            registered_event: registration.name_id || registration.name_en
          }
        });
      }
      
      if ((ticket?.status || registration.status) === 'cancelled') {
        return res.status(400).json({
          success: false,
          message: 'Tiket sudah dibatalkan',
          status: 'cancelled'
        });
      }
      
      const closed = await checkinClosedResponse(registration.event_id);
      if (closed) return res.status(403).json(closed);

      // Status check-in dibaca dari baris TIKET, bukan pendaftaran, sehingga
      // tiket ke-2 dari 4 tetap bisa discan walau tiket ke-1 sudah hadir.
      const currentStatus = ticket
        ? ticket.check_in_status
        : registration.check_in_status;
      
      if (currentStatus === 'checked_in') {
        return res.status(400).json({
          success: false,
          message: `Tiket ${ticketNo} sudah check-in sebelumnya`,
          status: 'already_checked',
          checked_in_at: ticket?.checked_in_at || registration.checked_in_at,
          data: {
            full_name: registration.full_name,
            email: registration.email,
            organization: registration.organization,
            ticket_no: ticketNo,
            ticket_count: total
          }
        });
      }
      
      // Perform check-in
      const now = new Date().toISOString();
      
      if (ticket) {
        await db.prepare(`
          UPDATE event_tickets 
          SET check_in_status = 'checked_in', checked_in_at = ?, checked_in_by = ?
          WHERE id = ?
        `).run(now, req.user.id, ticket.id);
        
        await db.prepare(`
          INSERT INTO checkin_logs (registration_id, ticket_id, officer_id, action)
          VALUES (?, ?, ?, 'check_in')
        `).run(ticket.registration_id, ticket.id, req.user.id);
      } else {
        // Fallback untuk pendaftaran tanpa baris tiket (data lama).
        await db.prepare(`
          UPDATE registrations 
          SET check_in_status = 'checked_in', checked_in_at = ?, checked_in_by = ?
          WHERE id = ?
        `).run(now, req.user.id, registration.id);
        
        await db.prepare(`
          INSERT INTO checkin_logs (registration_id, officer_id, action)
          VALUES (?, ?, 'check_in')
        `).run(registration.id, req.user.id);
      }
      
      res.json({
        success: true,
        message: 'Check-in berhasil',
        status: 'success',
        data: {
          full_name: registration.full_name,
          email: registration.email,
          organization: registration.organization,
          event_name_id: registration.name_id,
          event_name_en: registration.name_en,
          checked_in_at: now,
          ticket_no: ticketNo,
          ticket_count: total,
          attendee_name: ticket?.attendee_name || null,
          category: ticket?.category || null,
        }
      });
    } catch (err) {
      console.error('Check-in error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// POST /api/checkin/undo/:eventId/:code - Officer: Undo check-in
router.post('/undo/:eventId/:code',
  authenticateToken,
  requireOfficer,
  validators.ticketCode,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { eventId, code } = req.params;
      
      const found = await findTicketWithRegistration(code);
      if (!found) {
        return res.status(404).json({ success: false, message: 'Tiket tidak ditemukan' });
      }
      
      const { ticket, registration } = found;
      
      if (registration.event_id !== parseInt(eventId)) {
        return res.status(400).json({ success: false, message: 'Tiket bukan untuk event ini' });
      }
      
      if (ticket) {
        if (ticket.check_in_status !== 'checked_in') {
          return res.status(400).json({ success: false, message: 'Belum check-in' });
        }
        await db.prepare(`
          UPDATE event_tickets 
          SET check_in_status = 'pending', checked_in_at = NULL, checked_in_by = NULL
          WHERE id = ?
        `).run(ticket.id);
        
        await db.prepare(`
          INSERT INTO checkin_logs (registration_id, ticket_id, officer_id, action)
          VALUES (?, ?, ?, 'undo')
        `).run(ticket.registration_id, ticket.id, req.user.id);
      } else {
        if (registration.check_in_status !== 'checked_in') {
          return res.status(400).json({ success: false, message: 'Belum check-in' });
        }
        await db.prepare(`
          UPDATE registrations 
          SET check_in_status = 'pending', checked_in_at = NULL, checked_in_by = NULL
          WHERE id = ?
        `).run(registration.id);
        
        await db.prepare(`
          INSERT INTO checkin_logs (registration_id, officer_id, action)
          VALUES (?, ?, 'undo')
        `).run(registration.id, req.user.id);
      }
      
      res.json({ success: true, message: 'Check-in dibatalkan' });
    } catch (err) {
      console.error('Undo check-in error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

/**
 * Hadir Semua / Reset Semua untuk satu pendaftaran (semua tiketnya).
 * `code` boleh kode utama pendaftaran atau kode salah satu tiketnya.
 */
async function bulkCheckin(req, res, action) {
  try {
    const { eventId, code } = req.params;
    const found = await findTicketWithRegistration(code);
    if (!found) return res.status(404).json({ success: false, message: 'Tiket tidak ditemukan' });
    const { registration } = found;
    if (registration.event_id !== parseInt(eventId)) {
      return res.status(400).json({ success: false, message: 'Tiket bukan untuk event ini' });
    }
    if (registration.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Tiket sudah dibatalkan' });
    }
    if (action === 'check_in') {
      const closed = await checkinClosedResponse(registration.event_id);
      if (closed) return res.status(403).json(closed);
    }

    const from = action === 'check_in' ? 'pending' : 'checked_in';
    const tickets = await db.prepare(`
      SELECT id FROM event_tickets
      WHERE registration_id = ? AND status != 'cancelled' AND check_in_status = ?
    `).all(registration.id, from);
    const hasTicketRows = await db.prepare('SELECT COUNT(*) AS c FROM event_tickets WHERE registration_id = ?').get(registration.id);

    const now = new Date().toISOString();
    const stmts = [];
    if (Number(hasTicketRows?.c) > 0) {
      for (const t of tickets) {
        stmts.push(action === 'check_in'
          ? { sql: `UPDATE event_tickets SET check_in_status = 'checked_in', checked_in_at = ?, checked_in_by = ? WHERE id = ?`, args: [now, req.user.id, t.id] }
          : { sql: `UPDATE event_tickets SET check_in_status = 'pending', checked_in_at = NULL, checked_in_by = NULL WHERE id = ?`, args: [t.id] });
        stmts.push({
          sql: 'INSERT INTO checkin_logs (registration_id, ticket_id, officer_id, action) VALUES (?, ?, ?, ?)',
          args: [registration.id, t.id, req.user.id, action === 'check_in' ? 'check_in' : 'undo'],
        });
      }
    } else if (registration.check_in_status === from) {
      // Data lama tanpa baris tiket.
      stmts.push(action === 'check_in'
        ? { sql: `UPDATE registrations SET check_in_status = 'checked_in', checked_in_at = ?, checked_in_by = ? WHERE id = ?`, args: [now, req.user.id, registration.id] }
        : { sql: `UPDATE registrations SET check_in_status = 'pending', checked_in_at = NULL, checked_in_by = NULL WHERE id = ?`, args: [registration.id] });
      stmts.push({
        sql: 'INSERT INTO checkin_logs (registration_id, officer_id, action) VALUES (?, ?, ?)',
        args: [registration.id, req.user.id, action === 'check_in' ? 'check_in' : 'undo'],
      });
    }
    const changed = Number(hasTicketRows?.c) > 0 ? tickets.length : (stmts.length ? 1 : 0);
    if (!changed) {
      return res.status(400).json({
        success: false,
        message: action === 'check_in' ? 'Semua tiket sudah hadir' : 'Belum ada tiket yang hadir',
      });
    }
    await db.batch(stmts, 'write');
    res.json({
      success: true,
      message: action === 'check_in' ? `${changed} tiket ditandai hadir` : `${changed} tiket direset`,
      data: { changed },
    });
  } catch (err) {
    console.error('Bulk check-in error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
}

// POST /api/checkin/all/:eventId/:code - Officer/Admin: Hadir Semua (semua tiket satu pendaftaran)
router.post('/all/:eventId/:code', authenticateToken, requireOfficer, validators.ticketCode, handleValidationErrors,
  (req, res) => bulkCheckin(req, res, 'check_in'));

// POST /api/checkin/undo-all/:eventId/:code - Officer/Admin: Reset Semua
router.post('/undo-all/:eventId/:code', authenticateToken, requireOfficer, validators.ticketCode, handleValidationErrors,
  (req, res) => bulkCheckin(req, res, 'undo'));

// GET /api/checkin/stats/:eventId - Officer: Get check-in stats
// Statistik dihitung per TIKET (bukan per pendaftaran) supaya akurat saat satu
// orang punya beberapa tiket — tiap tiket dihitung sebagai satu kehadiran.
router.get('/stats/:eventId', authenticateToken, requireUsher, async (req, res) => {
  try {
    const { eventId } = req.params;
    
    const stats = await db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN check_in_status = 'checked_in' THEN 1 ELSE 0 END) as checked_in,
        SUM(CASE WHEN check_in_status = 'pending' THEN 1 ELSE 0 END) as pending
      FROM event_tickets 
      WHERE event_id = ? AND status = 'confirmed'
    `).get(eventId);
    
    // Fallback ke baris pendaftaran bila event ini belum punya tiket
    // (mis. data lama sebelum migrasi).
    let s = stats;
    if (!s || !s.total) {
      s = await db.prepare(`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN check_in_status = 'checked_in' THEN 1 ELSE 0 END) as checked_in,
          SUM(CASE WHEN check_in_status = 'pending' THEN 1 ELSE 0 END) as pending
        FROM registrations 
        WHERE event_id = ? AND status = 'confirmed'
      `).get(eventId);
    }
    
    const recent = await db.prepare(`
      SELECT r.full_name, t.ticket_no, u.full_name as officer_name,
             COALESCE(t.checked_in_at, r.checked_in_at) as checked_in_at
      FROM event_tickets t
      JOIN registrations r ON t.registration_id = r.id
      LEFT JOIN users u ON t.checked_in_by = u.id
      WHERE t.event_id = ? AND t.check_in_status = 'checked_in'
      ORDER BY COALESCE(t.checked_in_at, r.checked_in_at) DESC
      LIMIT 10
    `).all(eventId);
    
    res.json({ success: true, data: { stats: s, recent } });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
