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
import { syncAvailableTickets, mainUsedSql, anakUsedSql, mainCheckedSql, anakCheckedSql } from '../utils/capacity.js';

const router = express.Router();

// Konsep event: teks bebas (saran di form: "Natal Astra"). Kosong -> NULL.
const normalizeConcept = (v) => {
  const s = typeof v === 'string' ? v.trim().slice(0, 100) : '';
  return s || null;
};
const isNatalAstra = (concept) => (concept || '').trim().toLowerCase() === 'natal astra';
// Kunci acak untuk link registrasi khusus (tanpa batasan prefix email).
const newSpecialKey = () => crypto.randomBytes(12).toString('base64url');

/**
 * Periode registrasi (opsional). Frontend mengirim waktu ISO (UTC) dari input
 * datetime-local; kosong = tanpa batas. Disimpan sebagai ISO UTC agar
 * perbandingan dengan waktu server tidak terpengaruh zona waktu.
 */
function parseRegistrationWindow(start, end) {
  const norm = (v) => {
    if (v === undefined) return undefined;
    const s = typeof v === 'string' ? v.trim() : '';
    if (!s || s === 'null') return null;
    const t = Date.parse(s);
    return Number.isNaN(t) ? 'invalid' : new Date(t).toISOString();
  };
  const s = norm(start), e = norm(end);
  if (s === 'invalid') return { error: 'Waktu mulai registrasi tidak valid' };
  if (e === 'invalid') return { error: 'Waktu tutup registrasi tidak valid' };
  if (s && e && s >= e) return { error: 'Waktu tutup registrasi harus setelah waktu mulai' };
  return { start: s, end: e };
}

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
        event_concept, natal_anak_enabled, natal_anak_quota,
        registration_start, registration_end } = req.body;

      if (!name_id || !name_en || !event_date) {
        return res.status(400).json({ success: false, message: 'Name and date required' });
      }
      const regWindow = parseRegistrationWindow(registration_start, registration_end);
      if (regWindow.error) return res.status(400).json({ success: false, message: regWindow.error });
      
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
          consumption_enabled, event_concept, natal_anak_enabled, natal_anak_quota, special_link_key,
          registration_start, registration_end, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(slug, name_id, name_en, description_id || null, description_en || null,
        event_date, event_end_date || null, location || null, location_url || null,
        posterPath, tickets, tickets, restrictEmail, maxPerPerson, internalAstra,
        consumptionEnabled, concept, natalAnak, anakQuota, newSpecialKey(),
        regWindow.start ?? null, regWindow.end ?? null, req.user.id);
      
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
      if (req.body.registration_start !== undefined || req.body.registration_end !== undefined) {
        const w = parseRegistrationWindow(
          req.body.registration_start !== undefined ? req.body.registration_start : (existing.registration_start || ''),
          req.body.registration_end !== undefined ? req.body.registration_end : (existing.registration_end || ''),
        );
        if (w.error) return res.status(400).json({ success: false, message: w.error });
        setClause.push('registration_start = ?', 'registration_end = ?');
        values.push(w.start ?? null, w.end ?? null);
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

      // Kapasitas diubah -> sisa tiket dihitung ulang dari tiket terdaftar.
      if (req.body.total_tickets !== undefined) {
        try { await syncAvailableTickets(db, id); } catch (e) { console.error('Sync available_tickets error:', e); }
      }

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

/** Waktu "buka sampai" dari admin: kosong = tanpa batas, harus di masa depan. */
function parseUntil(v, label) {
  if (v === undefined || v === null || (typeof v === 'string' && (!v.trim() || v === 'null'))) return { value: null };
  const t = Date.parse(String(v));
  if (Number.isNaN(t)) return { error: `Waktu ${label} tidak valid` };
  if (t <= Date.now()) return { error: `Waktu ${label} harus di masa depan` };
  return { value: new Date(t).toISOString() };
}

// POST /api/events/:id/controls - Admin: buka/tutup pendaftaran & check-in kapan pun,
// opsional "buka sampai <waktu>", dan izinkan melebihi kapasitas.
// Body (semua opsional):
//   registration: 'open' | 'close', registration_until: ISO | null
//   checkin: 'open' | 'close', checkin_until: ISO | null
//   allow_over_capacity: boolean
router.post('/:id/controls', authenticateToken, requireAdmin, validators.idParam, handleValidationErrors,
  async (req, res) => {
    try {
      const event = await db.prepare('SELECT id, registration_start FROM events WHERE id = ?').get(req.params.id);
      if (!event) return res.status(404).json({ success: false, message: 'Event not found' });
      const body = req.body || {};
      const set = [], values = [];

      if (body.registration !== undefined) {
        if (body.registration === 'close') {
          set.push('registration_open = 0');
        } else if (body.registration === 'open') {
          const u = parseUntil(body.registration_until, 'tutup pendaftaran');
          if (u.error) return res.status(400).json({ success: false, message: u.error });
          set.push('registration_open = 1', 'registration_end = ?');
          values.push(u.value);
          // "Buka sekarang": waktu mulai di masa depan tidak lagi menahan pendaftaran.
          if (event.registration_start && Date.parse(event.registration_start) > Date.now()) {
            set.push('registration_start = NULL');
          }
        } else {
          return res.status(400).json({ success: false, message: 'registration harus open atau close' });
        }
      }

      if (body.checkin !== undefined) {
        if (body.checkin === 'close') {
          set.push('checkin_open = 0');
        } else if (body.checkin === 'open') {
          const u = parseUntil(body.checkin_until, 'tutup check-in');
          if (u.error) return res.status(400).json({ success: false, message: u.error });
          set.push('checkin_open = 1', 'checkin_until = ?');
          values.push(u.value);
        } else {
          return res.status(400).json({ success: false, message: 'checkin harus open atau close' });
        }
      }

      if (body.allow_over_capacity !== undefined) {
        set.push('allow_over_capacity = ?');
        values.push(toBool(body.allow_over_capacity) ? 1 : 0);
      }

      if (!set.length) return res.status(400).json({ success: false, message: 'Tidak ada perubahan' });
      set.push('updated_at = CURRENT_TIMESTAMP');
      await db.prepare(`UPDATE events SET ${set.join(', ')} WHERE id = ?`).run(...values, event.id);

      const updated = await db.prepare(`
        SELECT id, registration_open, registration_start, registration_end,
               checkin_open, checkin_until, allow_over_capacity
        FROM events WHERE id = ?
      `).get(event.id);
      res.json({ success: true, message: 'Pengaturan event diperbarui', data: updated });
    } catch (err) {
      console.error('Event controls error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// GET /api/events/:id/capacity - Admin: ringkasan kuota & check-in per kategori.
router.get('/:id/capacity', authenticateToken, requireAdmin, validators.idParam, handleValidationErrors,
  async (req, res) => {
    try {
      const id = req.params.id;
      const row = await db.prepare(`
        SELECT id, total_tickets, natal_anak_quota, natal_anak_enabled, event_concept,
               registration_open, registration_start, registration_end,
               checkin_open, checkin_until, allow_over_capacity,
               ${mainUsedSql('?')} AS main_used, ${anakUsedSql('?')} AS anak_used,
               ${mainCheckedSql('?')} AS main_checked, ${anakCheckedSql('?')} AS anak_checked
        FROM events WHERE id = ?
      `).get(id, id, id, id, id, id, id);
      if (!row) return res.status(404).json({ success: false, message: 'Event not found' });
      const n = (v) => Number(v) || 0;
      res.json({
        success: true,
        data: {
          natal: isNatalAstra(row.event_concept) && Number(row.natal_anak_enabled) === 1,
          main: { capacity: n(row.total_tickets), registered: n(row.main_used), checked_in: n(row.main_checked) },
          anak: { capacity: n(row.natal_anak_quota), registered: n(row.anak_used), checked_in: n(row.anak_checked) },
          registration_open: n(row.registration_open) === 1,
          registration_start: row.registration_start || null,
          registration_end: row.registration_end || null,
          checkin_open: row.checkin_open == null ? true : n(row.checkin_open) === 1,
          checkin_until: row.checkin_until || null,
          allow_over_capacity: n(row.allow_over_capacity) === 1,
        },
      });
    } catch (err) {
      console.error('Event capacity error:', err);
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
