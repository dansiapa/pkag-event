import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireOfficer } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';
import { registrationLimiter } from '../middleware/rateLimiter.js';
import { generateTicketCode, generateQRDataURL } from '../utils/qr.js';

const router = express.Router();

// POST /api/registrations - Public: Create registration
router.post('/',
  registrationLimiter,
  sanitizeAll,
  validators.registration,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { event_id, full_name, email, phone, organization, notes } = req.body;
      
      // Check event exists and open
      const event = db.prepare(`
        SELECT * FROM events WHERE id = ? AND is_active = 1 AND registration_open = 1
      `).get(event_id);
      
      if (!event) {
        return res.status(404).json({ success: false, message: 'Event not found or closed' });
      }
      
      if (event.available_tickets <= 0) {
        return res.status(400).json({ success: false, message: 'Event is sold out' });
      }
      
      // Check duplicate email for same event
      const existing = db.prepare(`
        SELECT id FROM registrations WHERE event_id = ? AND email = ? AND status = 'confirmed'
      `).get(event_id, email.toLowerCase());
      
      if (existing) {
        return res.status(400).json({ success: false, message: 'Email already registered' });
      }
      
      // Generate unique ticket code
      let ticketCode;
      do {
        ticketCode = generateTicketCode();
      } while (db.prepare('SELECT id FROM registrations WHERE ticket_code = ?').get(ticketCode));
      
      // Create registration (transaction)
      const insert = db.transaction(() => {
        const result = db.prepare(`
          INSERT INTO registrations (ticket_code, event_id, full_name, email, phone, organization, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(ticketCode, event_id, full_name, email.toLowerCase(), phone || null, organization || null, notes || null);
        
        db.prepare('UPDATE events SET available_tickets = available_tickets - 1 WHERE id = ?').run(event_id);
        
        return result;
      });
      
      const result = insert();
      
      // Generate QR code
      const qrCode = await generateQRDataURL(ticketCode);
      
      res.status(201).json({
        success: true,
        message: 'Registration successful',
        data: {
          id: result.lastInsertRowid,
          ticket_code: ticketCode,
          qr_code: qrCode,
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
    
    const registration = db.prepare(`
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

// GET /api/registrations/event/:eventId - Admin: Get registrations by event
router.get('/event/:eventId', authenticateToken, requireOfficer, (req, res) => {
  try {
    const { eventId } = req.params;
    const registrations = db.prepare(`
      SELECT * FROM registrations WHERE event_id = ? ORDER BY created_at DESC
    `).all(eventId);
    
    res.json({ success: true, data: registrations });
  } catch (err) {
    console.error('Registrations fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
