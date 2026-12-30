import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';
import { snapshotRawBody } from '../middleware/rawBody.js';
import { generalLimiter, uploadLimiter } from '../middleware/rateLimiter.js';
import { createUploadTicket } from '../utils/uploadTicket.js';
import { uploadDriver, newObjectId, createUploadTarget, verifyUploadedObject } from '../utils/uploadStorage.js';
import { gcsPublicUrl, gcsObjectNameFromUrl, deleteFromGcs } from '../utils/gcs.js';
import {
  getDriveFileMeta, isUnderRootFolder, isDriveConfigured,
  setDriveFilePublic, deleteDriveFile,
} from '../utils/googleDrive.js';

// Body asli sebelum sanitasi (nama file bisa memuat karakter ter-escape).
const raw = (req) => req.rawBody || req.body || {};

// Maksimum ukuran foto galeri (jembatan Apps Script mewajibkan base64 lewat POST)
const MAX_IMAGE_MB = 20;
const ALLOWED_IMAGE_MIME = /^image\/(jpeg|png|webp)$/;

// Sub-folder di dalam folder root Drive tempat semua foto galeri disimpan.
const DRIVE_SUBFOLDER = 'Galeri';

// GCS: objek galeri publik gallery/<uuid>.<ext> di GCS_BUCKET
const GCS_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const GCS_GALLERY_RE = /^gallery\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

const sanitizeFileName = (name) =>
  String(name || 'foto.jpg')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'foto.jpg';

/**
 * URL gambar Drive.
 *
 * Foto galeri disimpan di Drive dengan izin "anyone with the link", sehingga
 * lh3 bisa menyajikan thumbnail maupun ukuran penuh langsung ke browser —
 * TANPA lewat server (nol bandwidth server).
 *
 *   - thumb : -w800  -> grid galeri, ringan
 *   - full  : =s0    -> tampilan besar / lightbox
 *
 * Bila `image_path` bukan File ID Drive (mis. foto lama yang masih di
 * Cloudinary), nilai itu dibiarkan apa adanya supaya tetap tampil.
 */
function driveImageUrl(fileId, variant = 'thumb') {
  if (!fileId) return null;
  // URL Cloudinary / http legacy -> pakai langsung.
  if (/^https?:\/\//i.test(fileId)) return fileId;
  if (variant === 'full') return `https://lh3.googleusercontent.com/d/${fileId}=s0`;
  return `https://lh3.googleusercontent.com/d/${fileId}=-w800-h600`;
}

/** Bentuk respons item galeri yang dipakai frontend publik & admin. */
const toPublicItem = (row) => ({
  id: row.id,
  title_id: row.title_id,
  title_en: row.title_en,
  description_id: row.description_id,
  description_en: row.description_en,
  image_path: driveImageUrl(row.image_path, 'thumb'),
  image_full: driveImageUrl(row.image_path, 'full'),
  display_order: row.display_order,
  created_at: row.created_at,
});

const router = express.Router();

// Simpan body mentah sebelum route lain menyanitasinya: nama file dari
// browser bisa memuat karakter yang ter-escape oleh sanitizer, sedangkan kita
// butuh nilai persis aslinya untuk tiket upload.
router.use(snapshotRawBody);

// GET /api/gallery - Public: Get all active gallery items
// Mendukung ?limit=N untuk pratinjau (mis. 10 foto di halaman depan).
router.get('/', async (req, res) => {
  try {
    const items = await db.prepare(`
      SELECT id, title_id, title_en, description_id, description_en,
             image_path, display_order, created_at
      FROM gallery
      WHERE is_active = 1
      ORDER BY display_order ASC, created_at DESC
    `).all();

    const all = items.map(toPublicItem);
    const limit = parseInt(req.query.limit, 10);
    const data = Number.isInteger(limit) && limit > 0 ? all.slice(0, limit) : all;

    res.json({
      success: true,
      data,
      meta: { total: all.length, returned: data.length, has_more: all.length > data.length },
    });
  } catch (err) {
    console.error('Gallery fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/gallery/admin - Admin: Get all gallery items
router.get('/admin', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const items = await db.prepare(`
      SELECT * FROM gallery ORDER BY display_order ASC, created_at DESC
    `).all();

    res.json({
      success: true,
      data: items.map(toPublicItem),
    });
  } catch (err) {
    console.error('Gallery admin fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/gallery/upload/init - Admin: terbitkan tiket upload ke Google Drive
//
// Foto TIDAK melewati server ini. Browser mengunggah base64 langsung ke Apps
// Script Web App yang menyimpannya ke Google Drive - sama seperti alur upload
// pada form publik.
router.post('/upload/init',
  authenticateToken,
  requireAdmin,
  uploadLimiter,
  generalLimiter,
  async (req, res) => {
    try {
      const driver = uploadDriver('public');
      if (!driver) {
        return res.status(503).json({
          success: false,
          message: 'Layanan upload belum dikonfigurasi di server',
        });
      }

      const { file_name, mime_type, size_bytes } = raw(req);
      const mime = String(mime_type || '').toLowerCase();

      if (!ALLOWED_IMAGE_MIME.test(mime)) {
        return res.status(400).json({
          success: false,
          message: 'Format harus JPG, PNG, atau WEBP',
        });
      }

      const size = Number(size_bytes);
      if (!Number.isInteger(size) || size <= 0) {
        return res.status(400).json({ success: false, message: 'Ukuran file tidak valid' });
      }
      if (size > MAX_IMAGE_MB * 1024 * 1024) {
        return res.status(400).json({ success: false, message: `Ukuran maksimal ${MAX_IMAGE_MB}MB` });
      }

      const fileName = sanitizeFileName(file_name);

      // GCS: browser PUT langsung ke bucket publik via signed URL.
      if (driver === 'gcs') {
        const target = createUploadTarget({
          kind: 'public',
          name: `gallery/${newObjectId()}.${GCS_EXT[mime]}`,
          contentType: mime,
          cacheControl: 'public, max-age=31536000, immutable',
        });
        return res.json({
          success: true,
          data: { ...target, file_name: fileName, max_bytes: MAX_IMAGE_MB * 1024 * 1024 },
        });
      }

      const ticket = createUploadTicket({
        s: DRIVE_SUBFOLDER,  // sub-folder "Galeri" di dalam folder root
        n: fileName,        // nama file
        m: mime,            // mime type
        z: size,            // ukuran byte
        g: 'gallery',       // penanda asal dari modul galeri
        e: Date.now() + 10 * 60 * 1000, // kedaluwarsa 10 menit
      });

      res.json({
        success: true,
        data: {
          method: 'apps_script',
          upload_url: process.env.APPS_SCRIPT_UPLOAD_URL || '',
          ticket,
          file_name: fileName,
          max_bytes: MAX_IMAGE_MB * 1024 * 1024,
        },
      });
    } catch (err) {
      console.error('Gallery upload init error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// POST /api/gallery/upload/complete - Admin: verifikasi hasil upload, lalu simpan
//
// File dibuat publik "anyone with the link" supaya lh3 bisa menyajikan thumbnail
// dan ukuran penuh langsung ke browser (tanpa melewati server ini).
router.post('/upload/complete',
  authenticateToken,
  requireAdmin,
  uploadLimiter,
  generalLimiter,
  sanitizeAll,
  async (req, res) => {
    try {
      const body = raw(req);
      const { title_id, title_en, description_id, description_en, display_order } = body;

      // GCS: verifikasi objek (ukuran & tipe), simpan URL publiknya.
      if (body.object !== undefined) {
        const object = String(body.object || '');
        if (uploadDriver('public') !== 'gcs') {
          return res.status(503).json({ success: false, message: 'Layanan upload GCS belum dikonfigurasi di server' });
        }
        if (!GCS_GALLERY_RE.test(object)) {
          return res.status(400).json({ success: false, message: 'Objek upload tidak valid' });
        }
        await verifyUploadedObject({
          kind: 'public',
          name: object,
          maxBytes: MAX_IMAGE_MB * 1024 * 1024,
          mimeOk: (m) => ALLOWED_IMAGE_MIME.test(m),
        });
        const url = gcsPublicUrl(object);
        const result = await db.prepare(`
          INSERT INTO gallery (title_id, title_en, description_id, description_en, image_path, display_order)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          req.body.title_id || null,
          req.body.title_en || null,
          req.body.description_id || null,
          req.body.description_en || null,
          url,
          parseInt(display_order) || 0
        );
        return res.status(201).json({
          success: true,
          message: 'Foto galeri ditambahkan',
          data: { id: result.lastInsertRowid, image_path: url, image_full: url, file_name: sanitizeFileName(body.file_name) },
        });
      }

      const driveFileId = String(body.drive_file_id || '').trim();
      if (!driveFileId || driveFileId.length > 128) {
        return res.status(400).json({ success: false, message: 'drive_file_id tidak valid' });
      }

      let fileName = sanitizeFileName(body.name);
      let mimeType = String(body.mime_type || '').toLowerCase();

      // Verifikasi ketat via service account HANYA bila kredensial GOOGLE_* ada.
      if (isDriveConfigured()) {
        const meta = await getDriveFileMeta(driveFileId);
        if (meta.trashed) return res.status(400).json({ success: false, message: 'File sudah dihapus' });
        if (!meta.size || Number(meta.size) <= 0) {
          return res.status(400).json({ success: false, message: 'File kosong' });
        }
        if (!(await isUnderRootFolder(driveFileId))) {
          return res.status(400).json({ success: false, message: 'File berada di luar folder yang diizinkan' });
        }
        fileName = sanitizeFileName(meta.name);
        mimeType = String(meta.mimeType || mimeType).toLowerCase();

        // Jadikan publik agar lh3 bisa menyajikan gambar. Kegagalan tidak
        // membatalkan upload - foto tetap tersimpan, hanya tidak bisa dimuat
        // di galeri publik sampai izinnya diperbaiki manual.
        try {
          await setDriveFilePublic(driveFileId);
        } catch (permErr) {
          console.warn('Gallery: gagal menjadikan file publik (foto tetap disimpan):', permErr.message);
        }
      }

      if (!ALLOWED_IMAGE_MIME.test(mimeType)) {
        return res.status(400).json({ success: false, message: 'Format harus JPG, PNG, atau WEBP' });
      }

      // Disimpan sebagai File ID Drive (bukan URL) supaya backend bisa
      // membentuk URL lh3 sendiri dan tahu file mana yang harus dihapus.
      const result = await db.prepare(`
        INSERT INTO gallery (title_id, title_en, description_id, description_en, image_path, display_order)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        title_id || null,
        title_en || null,
        description_id || null,
        description_en || null,
        driveFileId,
        parseInt(display_order) || 0
      );

      res.status(201).json({
        success: true,
        message: 'Foto galeri ditambahkan',
        data: {
          id: result.lastInsertRowid,
          drive_file_id: driveFileId,
          image_path: driveImageUrl(driveFileId, 'thumb'),
          image_full: driveImageUrl(driveFileId, 'full'),
          file_name: fileName,
        },
      });
    } catch (err) {
      if (err.status === 400) return res.status(400).json({ success: false, message: err.message });
      console.error('Gallery upload complete error:', err);
      res.status(err.status === 404 ? 400 : 500).json({
        success: false,
        message: err.status === 404 ? 'File tidak ditemukan di Drive' : 'Server error',
      });
    }
  }
);

// PUT /api/gallery/:id - Admin: Update gallery item
router.put('/:id',
  authenticateToken,
  requireAdmin,
  validators.idParam,
  handleValidationErrors,
  sanitizeAll,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { title_id, title_en, description_id, description_en, display_order, is_active } = req.body;
      
      const existing = await db.prepare('SELECT * FROM gallery WHERE id = ?').get(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Gallery item not found' });
      }
      
      await db.prepare(`
        UPDATE gallery 
        SET title_id = ?, title_en = ?, description_id = ?, description_en = ?,
            display_order = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        title_id ?? existing.title_id,
        title_en ?? existing.title_en,
        description_id ?? existing.description_id,
        description_en ?? existing.description_en,
        display_order ?? existing.display_order,
        is_active ?? existing.is_active,
        id
      );
      
      res.json({ success: true, message: 'Gallery item updated' });
    } catch (err) {
      console.error('Gallery update error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// DELETE /api/gallery/:id - Admin: Delete gallery item
router.delete('/:id',
  authenticateToken,
  requireAdmin,
  validators.idParam,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { id } = req.params;
      
      const item = await db.prepare('SELECT image_path FROM gallery WHERE id = ?').get(id);
      if (!item) {
        return res.status(404).json({ success: false, message: 'Gallery item not found' });
      }
      
      // Foto di GCS (URL bucket ini) -> hapus objeknya.
      const gcsObject = gcsObjectNameFromUrl(item.image_path);
      if (gcsObject) {
        try {
          await deleteFromGcs(gcsObject);
        } catch (deleteError) {
          console.warn('Gagal menghapus foto dari GCS:', deleteError.message);
        }
      }
      // Hapus file di Drive bila galeri ini memang foto dari Drive (File ID).
      // Foto lama hasil Cloudinary (image_path berawalan http) dilewati saja.
      else if (!/^https?:\/\//i.test(item.image_path)) {
        try {
          await deleteDriveFile(item.image_path);
        } catch (deleteError) {
          // File sudah hilang / tidak punya akses: tetap hapus baris DB agar
          // galeri tidak menampilkan foto yang sudah tidak ada.
          console.warn('Gagal menghapus file dari Drive:', deleteError.message);
        }
      }
      
      await db.prepare('DELETE FROM gallery WHERE id = ?').run(id);
      
      res.json({ success: true, message: 'Gallery item deleted' });
    } catch (err) {
      console.error('Gallery delete error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

export default router;
