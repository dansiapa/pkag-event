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

// Pemakaian kuota dihitung dari tiket terdaftar (anak + pendamping = kuota Natal Anak).
import { CAPACITY_COLUMNS } from '../utils/capacity.js';

const router = express.Router();

// GET /api/events/stats - Public: Get statistics
router.get('/stats', async (req, res) => {
  try {
    const eventsCount = await db.prepare(`SELECT COUNT(*) as count FROM events WHERE is_active = 1`).get();
    const participantsCount = await db.prepare(`SELECT COUNT(*) as count FROM registrations`).get();
    const locationsCount = await db.prepare(`SELECT COUNT(DISTINCT location) as count FROM events WHERE is_active = 1 AND location IS NOT NULL AND location != ''`).get();
    
    res.json({ 
      success: true, 
      data: {
        events: eventsCount?.count || 0,
        participants: participantsCount?.count || 0,
        locations: locationsCount?.count || 0
      }
    });
  } catch (err) {
    console.error('Stats fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/events - Public: Get active events
router.get('/', async (req, res) => {
  try {
    const events = await db.prepare(`
      SELECT id, slug, name_id, name_en, description_id, description_en,
             event_date, event_end_date, location, location_url, poster_path,
             total_tickets, available_tickets, registration_open,
             restrict_email, max_ticket_per_person, internal_astra, consumption_enabled, event_concept, natal_anak_enabled,
             natal_anak_quota, allow_over_capacity, ${CAPACITY_COLUMNS},
             registration_start, registration_end, created_at
      FROM events WHERE is_active = 1 ORDER BY event_date ASC
    `).all();
    
    res.json({ success: true, data: events });
  } catch (err) {
    console.error('Events fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/events/:slug - Public: Get event by slug
router.get('/:slug', async (req, res) => {
  try {
    const { slug } = req.params;
    const event = await db.prepare(`
      SELECT id, slug, name_id, name_en, description_id, description_en,
             event_date, event_end_date, location, location_url, poster_path,
             total_tickets, available_tickets, registration_open,
             restrict_email, max_ticket_per_person, internal_astra, consumption_enabled, event_concept, natal_anak_enabled,
             natal_anak_quota, allow_over_capacity, ${CAPACITY_COLUMNS},
             registration_start, registration_end, created_at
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
router.get('/admin/all', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const events = await db.prepare(`SELECT *, ${CAPACITY_COLUMNS} FROM events ORDER BY created_at DESC`).all();
    res.json({ success: true, data: events });
  } catch (err) {
    console.error('Events admin error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
