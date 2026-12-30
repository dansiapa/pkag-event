import express from 'express';
import db from '../database/db.js';
import config from '../config.js';
import { generalLimiter } from '../middleware/rateLimiter.js';
import { createUploadTicket } from '../utils/uploadTicket.js';
import { getDriveFileMeta, isUnderRootFolder, isDriveConfigured } from '../utils/googleDrive.js';
import { snapshotRawBody } from '../middleware/rawBody.js';
import {
  uploadDriver, safeSegment, newObjectId, createUploadTarget, verifyUploadedObject,
} from '../utils/uploadStorage.js';

const router = express.Router();

// Ambil body ASLI sebelum sanitasi (nama file/sub-folder bisa memuat karakter
// yang disandikan sanitizer; untuk upload kita pakai data persis dari browser)
router.use(snapshotRawBody);
const raw = (req) => req.rawBody || req.body || {};

// Batas aman arsitektur: Apps Script menerima body POST maks ~50MB dan file
// dikirim sebagai base64 (naik ~33%), jadi batas realistis per file: 30MB.
export const FILE_HARD_MAX_MB = 30;
const DEFAULT_MAX_MB = 20;

const sanitizeFolderName = (name) =>
  (String(name || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)) || 'Upload';

const sanitizeFileName = (name) =>
  String(name || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file';

const isImageMime = (m) => /^image\//.test(m) && m !== 'image/svg+xml';
const isVideoMime = (m) => /^video\//.test(m);
const isVideoMp4Mime = (m) => /^video\/mp4$/i.test(m);

/** Aturan field upload yang diset admin: tipe yang diizinkan & ukuran maks. */
function fieldRules(field) {
  let rules = null;
  try { rules = field.validation_rules ? JSON.parse(field.validation_rules) : null; } catch { rules = null; }
  const allowed = rules?.allowed || 'both';
  const maxMb = Math.min(Math.max(parseInt(rules?.max_size_mb) || DEFAULT_MAX_MB, 1), FILE_HARD_MAX_MB);
  const mimeOk = (m) => (allowed === 'image' ? isImageMime(m)
    : allowed === 'video' ? isVideoMp4Mime(m)
    : (isImageMime(m) || isVideoMp4Mime(m)));
  return { allowed, maxMb, maxBytes: maxMb * 1024 * 1024, mimeOk };
}

// Objek lampiran: forms/<slug>/<sub-folder>/<uuid>-<nama file>
const UUID_RE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const formObjectPrefix = (slug) => `forms/${safeSegment(slug, 'form', 100)}/`;
export const isFormObject = (name, slug) => {
  if (typeof name !== 'string' || name.length > 400 || name.includes('..')) return false;
  const prefix = formObjectPrefix(slug);
  if (!name.startsWith(prefix)) return false;
  return new RegExp(`^[^/]+/${UUID_RE}-[^/]+$`).test(name.slice(prefix.length));
};
const fileNameFromObject = (name) => name.split('/').pop().replace(new RegExp(`^${UUID_RE}-`), '');

/** Ambil form publik aktif (jendela waktu start/end dihormati). */
async function getOpenForm(slug) {
  const form = await db.prepare('SELECT * FROM forms WHERE slug = ? AND is_active = 1 AND is_public = 1').get(slug);
  if (!form) return null;
  const now = new Date();
  if (form.start_date && new Date(form.start_date) > now) return null;
  if (form.end_date && new Date(form.end_date) < now) return null;
  return form;
}

/**
 * POST /api/forms/uploads/init
 * Publik: validasi aturan field upload (tipe & ukuran file yang diset admin),
 * lalu terbitkan tiket HMAC agar browser bisa mengunggah langsung ke Apps
 * Script (jembatan ke Google Drive) tanpa file melewati server ini.
 * Body: { form_slug, field_id, file_name, mime_type, size_bytes }
 */
router.post('/init', generalLimiter, async (req, res) => {
  try {
    const driver = uploadDriver('upload');
    if (!driver) {
      return res.status(503).json({ success: false, message: 'Layanan upload belum dikonfigurasi di server' });
    }
    const { form_slug, field_id, file_name, mime_type, size_bytes } = raw(req);

    const form = await getOpenForm(String(form_slug || ''));
    if (!form) return res.status(404).json({ success: false, message: 'Form tidak ditemukan atau sudah ditutup' });

    const field = await db.prepare('SELECT * FROM form_fields WHERE id = ? AND form_id = ?').get(field_id, form.id);
    if (!field || field.field_type !== 'file') {
      return res.status(400).json({ success: false, message: 'Field upload tidak valid' });
    }

    const { allowed, maxMb, mimeOk } = fieldRules(field);

    const mime = String(mime_type || '').toLowerCase();
    if (!mimeOk(mime)) {
      const expected = allowed === 'image' ? 'foto' : allowed === 'video' ? 'video MP4' : 'foto/video MP4';
      return res.status(400).json({ success: false, message: `Field ini hanya menerima file ${expected}` });
    }

    const size = Number(size_bytes);
    if (!Number.isInteger(size) || size <= 0) {
      return res.status(400).json({ success: false, message: 'Ukuran file tidak valid' });
    }
    if (size > maxMb * 1024 * 1024) {
      return res.status(400).json({ success: false, message: `Ukuran file maksimal ${maxMb}MB` });
    }

    const subfolder = sanitizeFolderName(field.label_id || field.label_en);
    // Nama file sudah MEMUAT prefix nama responden (dipasang frontend dari kolom
    // pertama form), jadi tidak perlu dikirim terpisah lagi.
    const fileName = sanitizeFileName(file_name);

    // GCS: browser PUT langsung ke bucket lampiran (privat) via signed URL.
    if (driver === 'gcs') {
      const object = `${formObjectPrefix(form.slug)}${safeSegment(subfolder, 'Upload', 80)}/${newObjectId()}-${safeSegment(fileName)}`;
      const target = createUploadTarget({ kind: 'upload', name: object, contentType: mime, cacheControl: 'private, max-age=0' });
      return res.json({
        success: true,
        data: { ...target, file_name: fileName, subfolder, max_bytes: maxMb * 1024 * 1024 },
      });
    }

    const ticket = createUploadTicket({
      s: subfolder,           // nama sub-folder di Drive
      n: fileName,            // nama file (prefix nama responden sudah termasuk)
      m: mime,                // mime type
      z: size,                // ukuran byte
      f: form.slug,           // form asal
      i: field.id,            // id field
      e: Date.now() + 10 * 60 * 1000, // kedaluwarsa 10 menit
    });

    res.json({
      success: true,
      data: {
        method: 'apps_script',
        upload_url: config.appsScriptUploadUrl,
        ticket,
        file_name: fileName,
        subfolder,
        max_bytes: maxMb * 1024 * 1024,
      },
    });
  } catch (err) {
    console.error('Upload init error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

/**
 * POST /api/forms/uploads/complete
 * Publik: verifikasi file benar-benar ada di Drive (service account punya akses
 * ke folder root), lalu kembalikan metadata rapi untuk disimpan sebagai jawaban.
 * Body: { form_slug, field_id, drive_file_id }
 */
router.post('/complete', generalLimiter, async (req, res) => {
  try {
    const { form_slug, field_id, drive_file_id, object } = raw(req);

    const form = await getOpenForm(String(form_slug || ''));
    if (!form) return res.status(404).json({ success: false, message: 'Form tidak ditemukan atau sudah ditutup' });

    const field = await db.prepare('SELECT * FROM form_fields WHERE id = ? AND form_id = ?').get(field_id, form.id);
    if (!field || field.field_type !== 'file') {
      return res.status(400).json({ success: false, message: 'Field upload tidak valid' });
    }

    // GCS: cek objek benar-benar ada, milik form ini, dan sesuai aturan field.
    if (object !== undefined) {
      if (uploadDriver('upload') !== 'gcs') {
        return res.status(503).json({ success: false, message: 'Layanan upload GCS belum dikonfigurasi di server' });
      }
      if (!isFormObject(object, form.slug)) {
        return res.status(400).json({ success: false, message: 'Objek upload tidak valid' });
      }
      const { maxBytes, mimeOk } = fieldRules(field);
      const meta = await verifyUploadedObject({ kind: 'upload', name: object, maxBytes, mimeOk });
      return res.json({
        success: true,
        data: { storage: 'gcs', object, name: fileNameFromObject(object), mime_type: meta.contentType, size: meta.size },
      });
    }

    if (!drive_file_id || typeof drive_file_id !== 'string' || drive_file_id.length > 128) {
      return res.status(400).json({ success: false, message: 'drive_file_id tidak valid' });
    }

    // Verifikasi ketat via service account HANYA bila kredensial GOOGLE_* tersedia.
    // Tanpa kredensial, metadata dari Apps Script dinormalisasi apa adanya —
    // Apps Script sendiri sudah memvalidasi tiket HMAC + kecocokan ukuran file.
    if (isDriveConfigured()) {
      const meta = await getDriveFileMeta(drive_file_id);
      if (meta.trashed) return res.status(400).json({ success: false, message: 'File sudah dihapus' });
      if (!meta.size || Number(meta.size) <= 0) return res.status(400).json({ success: false, message: 'File kosong' });
      if (!(await isUnderRootFolder(drive_file_id))) {
        return res.status(400).json({ success: false, message: 'File berada di luar folder upload yang diizinkan' });
      }
      return res.json({
        success: true,
        data: {
          drive_file_id: meta.id,
          name: meta.name,
          mime_type: meta.mimeType,
          size: Number(meta.size),
          view_link: meta.webViewLink,
        },
      });
    }

    // Mode tanpa service account: percayai metadata hasil upload Apps Script
    const bodyMeta = raw(req);
    const name = (String(bodyMeta?.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 200)) || 'file';
    const mimeType = String(bodyMeta?.mime_type || '').slice(0, 100);
    const size = Math.max(0, Math.min(Number(bodyMeta?.size) || 0, 100 * 1024 * 1024));
    const viewLinkRaw = String(bodyMeta?.view_link || '');
    if (!/^https:\/\//.test(viewLinkRaw)) {
      return res.status(400).json({ success: false, message: 'Metadata file tidak lengkap (view_link wajib)' });
    }
    const viewLink = viewLinkRaw.slice(0, 500);

    res.json({
      success: true,
      data: {
        drive_file_id,
        name,
        mime_type: mimeType,
        size,
        view_link: viewLink,
      },
    });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ success: false, message: err.message });
    console.error('Upload complete error:', err);
    res.status(err.status === 404 ? 400 : 500).json({
      success: false,
      message: err.status === 404 ? 'File tidak ditemukan di Drive' : 'Server error',
    });
  }
});

export default router;
