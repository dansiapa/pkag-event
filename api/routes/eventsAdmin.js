import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';
import upload, { setUploadType, handleUploadError } from '../middleware/upload.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { generateSlug } from '../utils/helpers.js';
import { toBool, toInt } from '../utils/coerce.js';
import { uploadToCloudinary, deleteFromCloudinary, getPublicIdFromUrl } from '../utils/cloudinary.js';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import config from '../config.js';

const router = express.Router();

// Konsep event: teks bebas (saran di form: "Natal Astra"). Kosong -> NULL.
const normalizeConcept = (v) => {
  const s = typeof v === 'string' ? v.trim().slice(0, 100) : '';
  return s || null;
};
const isNatalAstra = (concept) => (concept || '').trim().toLowerCase() === 'natal astra';
// Kunci acak untuk link registrasi khusus (tanpa batasan prefix email).
const newSpecialKey = () => crypto.randomBytes(12).toString('base64url');

// POST /api/events - Admin: Create event
router.post('/',
  authenticateToken, requireAdmin, uploadLimiter,
  setUploadType('events'), upload.single('poster'), handleUploadError,
  sanitizeAll,
  async (req, res) => {
    try {
      const { name_id, name_en, description_id, description_en,
        event_date, event_end_date, location, location_url, total_tickets,
        restrict_email, max_ticket_per_person, internal_astra, consumption_enabled,
        event_concept, natal_anak_enabled, natal_anak_quota } = req.body;
      
      if (!name_id || !name_en || !event_date) {
        return res.status(400).json({ success: false, message: 'Name and date required' });
      }
      
      let slug = generateSlug(name_en);
      const existing = await db.prepare('SELECT id FROM events WHERE slug = ?').get(slug);
      if (existing) slug = `${slug}-${Date.now()}`;
      
      let posterPath = null;
      if (req.file) {
        try {
          const uploaded = await uploadToCloudinary(req.file.buffer, 'pkag-event/events');
          posterPath = uploaded.secure_url;
        } catch (uploadError) {
          console.error('Cloudinary poster upload failed:', uploadError);
          return res.status(500).json({
            success: false,
            message: 'Gagal mengunggah poster ke penyimpanan cloud'
          });
        }
      }
      
      const tickets = parseInt(total_tickets) || 100;
      // Checkbox & batas tiket datang sebagai string dari FormData -> wajib
      // dikonversi eksplisit agar tidak tersimpan "false"/2x.
      const restrictEmail = toBool(restrict_email, false) ? 1 : 0;
      const maxPerPerson = toInt(max_ticket_per_person, { min: 1, max: 50, fallback: 2 });
      const internalAstra = toBool(internal_astra, false) ? 1 : 0;
      // Scan konsumsi: event baru default nonaktif kecuali admin mencentangnya.
      const consumptionEnabled = toBool(consumption_enabled, false) ? 1 : 0;
      const concept = normalizeConcept(event_concept);
      // Natal Anak hanya berlaku untuk konsep "Natal Astra".
      const natalAnak = isNatalAstra(concept) && toBool(natal_anak_enabled, false) ? 1 : 0;
      const anakQuota = natalAnak ? toInt(natal_anak_quota, { min: 0, max: 100000, fallback: 0 }) : 0;

      const result = await db.prepare(`
        INSERT INTO events (slug, name_id, name_en, description_id, description_en,
          event_date, event_end_date, location, location_url, poster_path,
          total_tickets, available_tickets, restrict_email, max_ticket_per_person, internal_astra,
          consumption_enabled, event_concept, natal_anak_enabled, natal_anak_quota, special_link_key, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(slug, name_id, name_en, description_id || null, description_en || null,
        event_date, event_end_date || null, location || null, location_url || null,
        posterPath, tickets, tickets, restrictEmail, maxPerPerson, internalAstra,
        consumptionEnabled, concept, natalAnak, anakQuota, newSpecialKey(), req.user.id);
      
      res.status(201).json({ success: true, message: 'Event created', data: { id: result.lastInsertRowid, slug } });
    } catch (err) {
      console.error('Event create error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// PUT /api/events/:id - Admin: Update event
router.put('/:id',
  authenticateToken, requireAdmin, uploadLimiter,
  setUploadType('events'), upload.single('poster'), handleUploadError,
  validators.idParam, handleValidationErrors, sanitizeAll,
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

      // Kolom baru: numberik & boolean. Nilai dari FormData berupa string,
      // jadi harus dinormalisasi agar tidak tersimpan "false"/"4"-butuh-angka.
      if (req.body.restrict_email !== undefined) {
        setClause.push('restrict_email = ?');
        values.push(toBool(req.body.restrict_email) ? 1 : 0);
      }
      if (req.body.internal_astra !== undefined) {
        setClause.push('internal_astra = ?');
        values.push(toBool(req.body.internal_astra) ? 1 : 0);
      }
      if (req.body.consumption_enabled !== undefined) {
        setClause.push('consumption_enabled = ?');
        values.push(toBool(req.body.consumption_enabled) ? 1 : 0);
      }
      if (req.body.event_concept !== undefined || req.body.natal_anak_enabled !== undefined) {
        const concept = req.body.event_concept !== undefined
          ? normalizeConcept(req.body.event_concept)
          : existing.event_concept;
        if (req.body.event_concept !== undefined) {
          setClause.push('event_concept = ?');
          values.push(concept);
        }
        const wantNatalAnak = req.body.natal_anak_enabled !== undefined
          ? toBool(req.body.natal_anak_enabled)
          : !!Number(existing.natal_anak_enabled);
        setClause.push('natal_anak_enabled = ?');
        values.push(isNatalAstra(concept) && wantNatalAnak ? 1 : 0);
      }
      if (req.body.natal_anak_quota !== undefined) {
        setClause.push('natal_anak_quota = ?');
        values.push(toInt(req.body.natal_anak_quota, { min: 0, max: 100000, fallback: 0 }));
      }
      if (req.body.max_ticket_per_person !== undefined) {
        setClause.push('max_ticket_per_person = ?');
        values.push(toInt(req.body.max_ticket_per_person, { min: 1, max: 50, fallback: 2 }));
      }
      
      // Ganti poster jika ada file baru
      let oldPosterToDelete = null;
      if (req.file) {
        try {
          const uploaded = await uploadToCloudinary(req.file.buffer, 'pkag-event/events');
          setClause.push('poster_path = ?');
          values.push(uploaded.secure_url);
          if (existing.poster_path && existing.poster_path.includes('cloudinary.com')) {
            oldPosterToDelete = existing.poster_path;
          }
        } catch (uploadError) {
          console.error('Cloudinary poster upload failed:', uploadError);
          return res.status(500).json({
            success: false,
            message: 'Gagal mengunggah poster ke penyimpanan cloud'
          });
        }
      }
      
      if (setClause.length === 0) return res.status(400).json({ success: false, message: 'No fields' });
      
      setClause.push('updated_at = CURRENT_TIMESTAMP');
      values.push(id);
      await db.prepare(`UPDATE events SET ${setClause.join(', ')} WHERE id = ?`).run(...values);
      
      // Hapus poster lama dari Cloudinary setelah update berhasil (best effort)
      if (oldPosterToDelete) {
        const publicId = getPublicIdFromUrl(oldPosterToDelete);
        if (publicId) {
          try {
            await deleteFromCloudinary(publicId);
          } catch (deleteError) {
            console.warn('Gagal menghapus poster lama dari Cloudinary:', deleteError);
          }
        }
      }
      
      res.json({ success: true, message: 'Event updated' });
    } catch (err) {
      console.error('Event update error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// POST /api/events/:id/special-link - Admin: buat / ganti kunci link registrasi khusus.
// Link lama otomatis tidak berlaku lagi setelah diganti.
router.post('/:id/special-link', authenticateToken, requireAdmin, validators.idParam, handleValidationErrors,
  async (req, res) => {
    try {
      const existing = await db.prepare('SELECT id, slug FROM events WHERE id = ?').get(req.params.id);
      if (!existing) return res.status(404).json({ success: false, message: 'Event not found' });
      const key = newSpecialKey();
      await db.prepare('UPDATE events SET special_link_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(key, existing.id);
      res.json({ success: true, message: 'Link khusus diperbarui', data: { special_link_key: key, slug: existing.slug } });
    } catch (err) {
      console.error('Special link error:', err);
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
