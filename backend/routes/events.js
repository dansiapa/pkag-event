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

// GET /api/events - Public: Get active events
router.get('/', (req, res) => {
  try {
    const events = db.prepare(`
      SELECT id, slug, name_id, name_en, description_id, description_en,
             event_date, event_end_date, location, location_url, poster_path,
             total_tickets, available_tickets, registration_open, created_at
      FROM events WHERE is_active = 1 ORDER BY event_date ASC
    `).all();
    
    res.json({ success: true, data: events });
  } catch (err) {
    console.error('Events fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/events/:slug - Public: Get event by slug
router.get('/:slug', (req, res) => {
  try {
    const { slug } = req.params;
    const event = db.prepare(`
      SELECT id, slug, name_id, name_en, description_id, description_en,
             event_date, event_end_date, location, location_url, poster_path,
             total_tickets, available_tickets, registration_open, created_at
      FROM events WHERE slug = ? AND is_active = 1
    `).get(slug);
    
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }
    res.json({ success: true, data: event });
  } catch (err) {
    console.error('Event fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/events/admin/all - Admin: Get all events
router.get('/admin/all', authenticateToken, requireAdmin, (req, res) => {
  try {
    const events = db.prepare('SELECT * FROM events ORDER BY created_at DESC').all();
    res.json({ success: true, data: events });
  } catch (err) {
    console.error('Events admin error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
