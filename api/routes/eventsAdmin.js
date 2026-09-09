import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';
import upload, { setUploadType, handleUploadError } from '../middleware/upload.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { generateSlug } from '../utils/helpers.js';
import fs from 'fs';
import path from 'path';
import config from '../config.js';

const router = express.Router();

// POST /api/events - Admin: Create event
router.post('/',
  authenticateToken, requireAdmin, uploadLimiter,
  setUploadType('events'), upload.single('poster'), handleUploadError,
  sanitizeAll,
  async (req, res) => {
    try {
      const { name_id, name_en, description_id, description_en,
        event_date, event_end_date, location, location_url, total_tickets } = req.body;
      
      if (!name_id || !name_en || !event_date) {
        return res.status(400).json({ success: false, message: 'Name and date required' });
      }
      
      let slug = generateSlug(name_en);
      const existing = await db.prepare('SELECT id FROM events WHERE slug = ?').get(slug);
      if (existing) slug = `${slug}-${Date.now()}`;
      
      const posterPath = req.file ? `/uploads/events/${req.file.filename}` : null;
      const tickets = parseInt(total_tickets) || 100;
      
      const result = await db.prepare(`
        INSERT INTO events (slug, name_id, name_en, description_id, description_en,
          event_date, event_end_date, location, location_url, poster_path,
          total_tickets, available_tickets, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(slug, name_id, name_en, description_id || null, description_en || null,
        event_date, event_end_date || null, location || null, location_url || null,
        posterPath, tickets, tickets, req.user.id);
      
      res.status(201).json({ success: true, message: 'Event created', data: { id: result.lastInsertRowid, slug } });
    } catch (err) {
      console.error('Event create error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// PUT /api/events/:id - Admin: Update event
router.put('/:id', authenticateToken, requireAdmin, validators.idParam, handleValidationErrors, sanitizeAll,
  async (req, res) => {
    try {
      const { id } = req.params;
      const existing = await db.prepare('SELECT * FROM events WHERE id = ?').get(id);
      if (!existing) return res.status(404).json({ success: false, message: 'Event not found' });
      
      const fields = ['name_id', 'name_en', 'description_id', 'description_en',
        'event_date', 'event_end_date', 'location', 'location_url', 'total_tickets', 'is_active', 'registration_open'];
      const setClause = [], values = [];
      
      for (const field of fields) {
        if (req.body[field] !== undefined) {
          setClause.push(`${field} = ?`);
          values.push(req.body[field]);
        }
      }
      if (setClause.length === 0) return res.status(400).json({ success: false, message: 'No fields' });
      
      setClause.push('updated_at = CURRENT_TIMESTAMP');
      values.push(id);
      await db.prepare(`UPDATE events SET ${setClause.join(', ')} WHERE id = ?`).run(...values);
      
      res.json({ success: true, message: 'Event updated' });
    } catch (err) {
      console.error('Event update error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// DELETE /api/events/:id
router.delete('/:id', authenticateToken, requireAdmin, validators.idParam, handleValidationErrors,
  async (req, res) => {
    try {
      const { id } = req.params;
      const event = await db.prepare('SELECT poster_path FROM events WHERE id = ?').get(id);
      if (!event) return res.status(404).json({ success: false, message: 'Event not found' });
      
      if (event.poster_path) {
        const filePath = path.join(config.uploadPath, event.poster_path.replace('/uploads/', ''));
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
      await db.prepare('DELETE FROM events WHERE id = ?').run(id);
      
      res.json({ success: true, message: 'Event deleted' });
    } catch (err) {
      console.error('Event delete error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

export default router;
