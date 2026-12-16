import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireOfficer, requireUsher } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';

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
