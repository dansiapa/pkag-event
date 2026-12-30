/**
 * Penyimpanan file upload (lampiran form publik & foto galeri).
 *
 * Env UPLOAD_STORAGE:
 *   gcs          - browser mengunggah langsung ke Google Cloud Storage lewat
 *                  signed URL (PUT). Lampiran form -> GCS_UPLOAD_BUCKET
 *                  (privat; bawaan = GCS_BUCKET), galeri -> GCS_BUCKET (publik).
 *   apps_script  - jembatan lama: Apps Script Web App -> Google Drive.
 * Kosong: gcs bila GCS_BUCKET + kredensial service account lengkap, selain itu
 * apps_script bila APPS_SCRIPT_UPLOAD_URL + APPS_SCRIPT_SECRET diisi.
 *
 * Bucket butuh CORS untuk PUT dari domain aplikasi (lihat deploy/aws/gcs-cors.json).
 */
import crypto from 'crypto';
import { isGcsUploadConfigured, createSignedUrl, getGcsObjectMeta, deleteFromGcs, gcsBucket } from './gcs.js';
import { isUploadBridgeConfigured } from './uploadTicket.js';

const wanted = String(process.env.UPLOAD_STORAGE || '').trim().toLowerCase().replace('-', '_');

/** 'gcs' | 'apps_script' | null (belum dikonfigurasi). */
export function uploadDriver(kind = 'public') {
  if (wanted === 'gcs') return isGcsUploadConfigured(kind) ? 'gcs' : null;
  if (wanted === 'apps_script') return isUploadBridgeConfigured() ? 'apps_script' : null;
  if (isGcsUploadConfigured(kind)) return 'gcs';
  if (isUploadBridgeConfigured()) return 'apps_script';
  return null;
}

if (wanted && !['gcs', 'apps_script'].includes(wanted)) {
  console.warn(`Upload: UPLOAD_STORAGE="${wanted}" tidak dikenal (pakai gcs atau apps_script)`);
} else if (wanted === 'gcs' && !isGcsUploadConfigured('upload')) {
  console.warn('Upload: UPLOAD_STORAGE=gcs tetapi GCS_BUCKET / kredensial service account belum lengkap');
}

const UPLOAD_URL_TTL = 15 * 60; // detik — cukup untuk video 30MB di koneksi lambat
export const VIEW_URL_TTL = 12 * 60 * 60; // link lihat lampiran untuk admin

/** Segmen path yang aman untuk nama objek (tanpa '/', kontrol, dan '..'). */
export const safeSegment = (s, fallback = 'file', max = 120) => {
  const v = String(s || '')
    .normalize('NFC')
    .replace(/[\\/\u0000-\u001f\u007f]/g, '_')
    // '#?[]*' bermasalah di URL; '<>"'&`' diubah sanitizer XSS saat submit
    // form, sehingga nama objek tidak lagi cocok — ganti semuanya dengan '_'.
    .replace(/[#?[\]*<>"'&`]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '_')
    .slice(0, max);
  return v || fallback;
};

export const newObjectId = () => crypto.randomUUID();

/**
 * Terbitkan URL upload untuk objek baru. Header yang dikembalikan WAJIB
 * dikirim persis oleh browser (ikut ditandatangani).
 */
export function createUploadTarget({ kind, name, contentType, cacheControl }) {
  const headers = { 'Content-Type': contentType };
  if (cacheControl) headers['Cache-Control'] = cacheControl;
  const url = createSignedUrl({
    method: 'PUT',
    name,
    bucketName: gcsBucket(kind),
    expiresSec: UPLOAD_URL_TTL,
    headers,
  });
  return { method: 'gcs', upload_url: url, headers, object: name };
}

/**
 * Pastikan objek hasil upload ada & sesuai (ukuran maks, tipe). Objek yang
 * tidak sesuai DIHAPUS agar bucket tidak menampung file yang ditolak.
 * Returns metadata GCS.
 */
export async function verifyUploadedObject({ kind, name, maxBytes, mimeOk }) {
  const bucketName = gcsBucket(kind);
  let meta;
  try {
    meta = await getGcsObjectMeta(name, bucketName);
  } catch (err) {
    if (err.status === 404) {
      const e = new Error('File belum terunggah. Coba lagi.');
      e.status = 400;
      throw e;
    }
    throw err;
  }
  const size = Number(meta.size);
  const type = String(meta.contentType || '').toLowerCase();
  let problem = null;
  if (!size) problem = 'File kosong';
  else if (size > maxBytes) problem = `Ukuran file maksimal ${Math.round(maxBytes / 1024 / 1024)}MB`;
  else if (!mimeOk(type)) problem = 'Tipe file tidak diizinkan';
  if (problem) {
    try { await deleteFromGcs(name, bucketName); } catch (e) { console.warn('Upload: gagal menghapus objek yang ditolak:', e.message); }
    const e = new Error(problem);
    e.status = 400;
    throw e;
  }
  return { size, contentType: type };
}

/** Link sementara untuk membuka objek (admin). */
export function createViewUrl({ kind, name, fileName }) {
  const fn = String(fileName || name.split('/').pop()).replace(/["\\\r\n]/g, '_');
  return createSignedUrl({
    method: 'GET',
    name,
    bucketName: gcsBucket(kind),
    expiresSec: VIEW_URL_TTL,
    query: { 'response-content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(fn)}` },
  });
}
