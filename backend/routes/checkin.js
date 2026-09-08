import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireOfficer } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';

const router = express.Router();

// POST /api/checkin/:eventId/:code - Officer: Check in by ticket code for specific event
router.post('/:eventId/:code',
  authenticateToken,
  requireOfficer,
  validators.ticketCode,
  handleValidationErrors,
  (req, res) => {
    try {
      const { eventId, code } = req.params;
      
      const registration = db.prepare(`
        SELECT r.*, e.name_id, e.name_en, e.event_date
        FROM registrations r
        JOIN events e ON r.event_id = e.id
        WHERE r.ticket_code = ?
      `).get(code);
      
      if (!registration) {
        return res.status(404).json({
          success: false,
          message: 'Tiket tidak ditemukan',
          status: 'invalid'
        });
      }
      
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
      
      if (registration.status === 'cancelled') {
        return res.status(400).json({
          success: false,
          message: 'Tiket sudah dibatalkan',
          status: 'cancelled'
        });
      }
      
      if (registration.check_in_status === 'checked_in') {
        return res.status(400).json({
          success: false,
          message: 'Sudah check-in sebelumnya',
          status: 'already_checked',
          checked_in_at: registration.checked_in_at,
          data: {
            full_name: registration.full_name,
            email: registration.email,
            organization: registration.organization
          }
        });
      }
      
      // Perform check-in
      const now = new Date().toISOString();
      
      db.transaction(() => {
        db.prepare(`
          UPDATE registrations 
          SET check_in_status = 'checked_in', checked_in_at = ?, checked_in_by = ?
          WHERE id = ?
        `).run(now, req.user.id, registration.id);
        
        db.prepare(`
          INSERT INTO checkin_logs (registration_id, officer_id, action)
          VALUES (?, ?, 'check_in')
        `).run(registration.id, req.user.id);
      })();
      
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
          checked_in_at: now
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
  (req, res) => {
    try {
      const { eventId, code } = req.params;
      
      const registration = db.prepare(`
        SELECT * FROM registrations WHERE ticket_code = ?
      `).get(code);
      
      if (!registration) {
        return res.status(404).json({ success: false, message: 'Tiket tidak ditemukan' });
      }
      
      if (registration.event_id !== parseInt(eventId)) {
        return res.status(400).json({ success: false, message: 'Tiket bukan untuk event ini' });
      }
      
      if (registration.check_in_status !== 'checked_in') {
        return res.status(400).json({ success: false, message: 'Belum check-in' });
      }
      
      db.transaction(() => {
        db.prepare(`
          UPDATE registrations 
          SET check_in_status = 'pending', checked_in_at = NULL, checked_in_by = NULL
          WHERE id = ?
        `).run(registration.id);
        
        db.prepare(`
          INSERT INTO checkin_logs (registration_id, officer_id, action)
          VALUES (?, ?, 'undo')
        `).run(registration.id, req.user.id);
      })();
      
      res.json({ success: true, message: 'Check-in dibatalkan' });
    } catch (err) {
      console.error('Undo check-in error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// GET /api/checkin/stats/:eventId - Officer: Get check-in stats
router.get('/stats/:eventId', authenticateToken, requireOfficer, (req, res) => {
  try {
    const { eventId } = req.params;
    
    const stats = db.prepare(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN check_in_status = 'checked_in' THEN 1 ELSE 0 END) as checked_in,
        SUM(CASE WHEN check_in_status = 'pending' THEN 1 ELSE 0 END) as pending
      FROM registrations 
      WHERE event_id = ? AND status = 'confirmed'
    `).get(eventId);
    
    const recent = db.prepare(`
      SELECT r.full_name, r.checked_in_at, u.full_name as officer_name
      FROM registrations r
      LEFT JOIN users u ON r.checked_in_by = u.id
      WHERE r.event_id = ? AND r.check_in_status = 'checked_in'
      ORDER BY r.checked_in_at DESC
      LIMIT 10
    `).all(eventId);
    
    res.json({ success: true, data: { stats, recent } });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
