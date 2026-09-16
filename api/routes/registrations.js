import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireOfficer, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';
import { registrationLimiter } from '../middleware/rateLimiter.js';
import { generateTicketCode, generateQRDataURL, generateQRBuffer } from '../utils/qr.js';
import { sendTicketEmail, buildTicketUrl, isMailerConfigured } from '../utils/mailer.js';

const router = express.Router();

// POST /api/registrations - Public: Create registration
router.post('/',
  registrationLimiter,
  sanitizeAll,
  validators.registration,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { event_id, full_name, email, phone, organization, notes, ticket_count = 1 } = req.body;
      
      // Validate phone is required
      if (!phone || phone.trim() === '') {
        return res.status(400).json({ success: false, message: 'Nomor HP wajib diisi' });
      }
      
      // Normalize phone number (remove spaces, dashes)
      const normalizedPhone = phone.replace(/[\s\-()]/g, '');
      
      // Validate ticket count (1-2)
      const ticketQty = Math.min(Math.max(parseInt(ticket_count) || 1, 1), 2);
      
      // Check event exists and open
      const event = await db.prepare(`
        SELECT * FROM events WHERE id = ? AND is_active = 1 AND registration_open = 1
      `).get(event_id);
      
      if (!event) {
        return res.status(404).json({ success: false, message: 'Event tidak ditemukan atau sudah ditutup' });
      }
      
      if (event.available_tickets < ticketQty) {
        return res.status(400).json({ success: false, message: `Tiket tidak cukup. Tersisa ${event.available_tickets} tiket` });
      }
      
      // Check existing registrations by phone for same event (max 2 tickets total)
      let currentTickets = 0;
      try {
        const existingByPhone = await db.prepare(`
          SELECT COALESCE(SUM(COALESCE(ticket_count, 1)), 0) as total_tickets 
          FROM registrations 
          WHERE event_id = ? AND phone = ? AND status = 'confirmed'
        `).get(event_id, normalizedPhone);
        currentTickets = existingByPhone?.total_tickets || 0;
      } catch (e) {
        // Fallback if ticket_count column doesn't exist
        const existingCount = await db.prepare(`
          SELECT COUNT(*) as count FROM registrations 
          WHERE event_id = ? AND phone = ? AND status = 'confirmed'
        `).get(event_id, normalizedPhone);
        currentTickets = existingCount?.count || 0;
      }
      
      if (currentTickets >= 2) {
        return res.status(400).json({ success: false, message: 'Nomor HP ini sudah mendaftar 2 tiket (maksimal)' });
      }
      
      if (currentTickets + ticketQty > 2) {
        const remaining = 2 - currentTickets;
        return res.status(400).json({ success: false, message: `Nomor HP ini hanya bisa mendaftar ${remaining} tiket lagi` });
      }
      
      // Generate unique ticket code
      let ticketCode;
      let existingTicket;
      do {
        ticketCode = generateTicketCode();
        existingTicket = await db.prepare('SELECT id FROM registrations WHERE ticket_code = ?').get(ticketCode);
      } while (existingTicket);
      
      // Create registration
      let result;
      try {
        result = await db.prepare(`
          INSERT INTO registrations (ticket_code, event_id, full_name, email, phone, organization, notes, ticket_count)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(ticketCode, event_id, full_name, email.toLowerCase(), normalizedPhone, organization || null, notes || null, ticketQty);
      } catch (e) {
        // Fallback if ticket_count column doesn't exist
        result = await db.prepare(`
          INSERT INTO registrations (ticket_code, event_id, full_name, email, phone, organization, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(ticketCode, event_id, full_name, email.toLowerCase(), normalizedPhone, organization || null, notes || null);
      }
      
      // Update available tickets
      await db.prepare('UPDATE events SET available_tickets = available_tickets - ? WHERE id = ?').run(ticketQty, event_id);
      
      // Generate QR code
      const qrCode = await generateQRDataURL(ticketCode);
      
      // Kirim email e-tiket (kegagalan email tidak membatalkan pendaftaran)
      const emailResult = await sendTicketEmail({
        to: email.toLowerCase(),
        fullName: full_name,
        eventName: event.name_id || event.name_en,
        eventDate: event.event_date,
        location: event.location,
        ticketCode,
        ticketCount: ticketQty
      });
      
      res.status(201).json({
        success: true,
        message: 'Pendaftaran berhasil',
        data: {
          id: result.lastInsertRowid,
          ticket_code: ticketCode,
          ticket_count: ticketQty,
          qr_code: qrCode,
          ticket_url: buildTicketUrl(ticketCode),
          email_sent: emailResult.sent,
          email_error: emailResult.sent ? null : emailResult.error,
          email_configured: isMailerConfigured(),
          event: { name_id: event.name_id, name_en: event.name_en, event_date: event.event_date }
        }
      });
    } catch (err) {
      console.error('Registration error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// GET /api/registrations/ticket/:code - Public: Get ticket by code
router.get('/ticket/:code', validators.ticketCode, handleValidationErrors, async (req, res) => {
  try {
    const { code } = req.params;
    
    const registration = await db.prepare(`
      SELECT r.*, e.name_id as event_name_id, e.name_en as event_name_en,
             e.event_date, e.location, e.poster_path
      FROM registrations r
      JOIN events e ON r.event_id = e.id
      WHERE r.ticket_code = ?
    `).get(code);
    
    if (!registration) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }
    
    const qrCode = await generateQRDataURL(code);
    
    res.json({
      success: true,
      data: { ...registration, qr_code: qrCode }
    });
  } catch (err) {
    console.error('Ticket fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/registrations/ticket/:code/qr.png - Public: Download QR code as PNG
router.get('/ticket/:code/qr.png', validators.ticketCode, handleValidationErrors, async (req, res) => {
  try {
    const { code } = req.params;
    
    const registration = await db.prepare('SELECT id FROM registrations WHERE ticket_code = ?').get(code);
    if (!registration) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }
    
    const buffer = await generateQRBuffer(code);
    
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="tiket-${code}.png"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (err) {
    console.error('QR download error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/registrations/event/:eventId - Admin: Get registrations by event
router.get('/event/:eventId', authenticateToken, requireOfficer, async (req, res) => {
  try {
    const { eventId } = req.params;
    const registrations = await db.prepare(`
      SELECT * FROM registrations WHERE event_id = ? ORDER BY created_at DESC
    `).all(eventId);
    
    res.json({ success: true, data: registrations });
  } catch (err) {
    console.error('Registrations fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/registrations/admin/all - Admin: Get all registrations with event info
router.get('/admin/all', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { event_id } = req.query;
    
    let query = `
      SELECT r.*, e.name_id as event_name_id, e.name_en as event_name_en, e.event_date
      FROM registrations r
      JOIN events e ON r.event_id = e.id
    `;
    
    if (event_id) {
      query += ` WHERE r.event_id = ?`;
      const registrations = await db.prepare(query + ' ORDER BY r.created_at DESC').all(event_id);
      return res.json({ success: true, data: registrations });
    }
    
    const registrations = await db.prepare(query + ' ORDER BY r.created_at DESC').all();
    res.json({ success: true, data: registrations });
  } catch (err) {
    console.error('Admin registrations error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/registrations/admin/export/:eventId - Admin: Export registrations as CSV
router.get('/admin/export/:eventId', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { eventId } = req.params;
    
    const event = await db.prepare('SELECT name_en FROM events WHERE id = ?').get(eventId);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }
    
    const registrations = await db.prepare(`
      SELECT ticket_code, full_name, email, phone, organization, ticket_count, 
             status, check_in_status, created_at
      FROM registrations 
      WHERE event_id = ? 
      ORDER BY created_at ASC
    `).all(eventId);
    
    // Generate CSV
    const headers = ['Kode Tiket', 'Nama', 'Email', 'No HP', 'Organisasi', 'Jumlah Tiket', 'Status', 'Check-in', 'Tanggal Daftar'];
    const rows = registrations.map(r => [
      r.ticket_code,
      r.full_name,
      r.email,
      r.phone || '-',
      r.organization || '-',
      r.ticket_count || 1,
      r.status,
      r.check_in_status,
      r.created_at
    ]);
    
    const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${v}"`).join(','))].join('\n');
    
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="registrations-${event.name_en.replace(/\s+/g, '-')}.csv"`);
    res.send('\uFEFF' + csv); // BOM for Excel UTF-8
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
