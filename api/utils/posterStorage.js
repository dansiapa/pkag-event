/**
 * Penyimpanan poster event — memilih backend lewat env POSTER_STORAGE:
 *
 *   gcs        - Google Cloud Storage (lihat utils/gcs.js)
 *   cloudinary - Cloudinary (lihat utils/cloudinary.js)
 *
 * Bila POSTER_STORAGE kosong: GCS dipakai jika GCS_BUCKET diisi, selain itu Cloudinary.
 *
 * Penghapusan poster lama mengikuti asal URL-nya, jadi poster lama di Cloudinary
 * tetap bisa dibersihkan walaupun poster baru sudah disimpan di GCS.
 */
import path from 'path';
import crypto from 'crypto';
import { uploadToCloudinary, deleteFromCloudinary, getPublicIdFromUrl } from './cloudinary.js';
import { uploadToGcs, deleteFromGcs, gcsObjectNameFromUrl, isGcsConfigured } from './gcs.js';

const driver = (process.env.POSTER_STORAGE || (process.env.GCS_BUCKET ? 'gcs' : 'cloudinary')).toLowerCase();
const GCS_FOLDER = (process.env.GCS_POSTER_FOLDER || 'events').replace(/^\/+|\/+$/g, '');

const EXT_BY_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

export const posterStorageDriver = driver;

if (driver === 'gcs' && !isGcsConfigured()) {
  console.warn('Poster: POSTER_STORAGE=gcs tetapi GCS_BUCKET / kredensial service account belum lengkap');
}

/**
 * Simpan poster. `file` = objek multer (buffer, mimetype, originalname).
 * Returns URL publik poster.
 */
export async function uploadPoster(file) {
  if (driver === 'gcs') {
    const ext = EXT_BY_MIME[file.mimetype] || path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const name = `${GCS_FOLDER}/${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    const { url } = await uploadToGcs(file.buffer, name, file.mimetype || 'image/jpeg');
    return url;
  }
  const uploaded = await uploadToCloudinary(file.buffer, 'pkag-event/events');
  return uploaded.secure_url;
}

/** Hapus poster lama berdasarkan URL-nya (best effort; tidak pernah throw). */
export async function deletePoster(url) {
  if (!url) return;
  try {
    const gcsName = gcsObjectNameFromUrl(url);
    if (gcsName) {
      await deleteFromGcs(gcsName);
      return;
    }
    if (url.includes('cloudinary.com') && process.env.CLOUDINARY_API_SECRET) {
      const publicId = getPublicIdFromUrl(url);
      if (publicId) await deleteFromCloudinary(publicId);
    }
  } catch (err) {
    console.warn('Gagal menghapus poster lama:', err.message || err);
  }
}
