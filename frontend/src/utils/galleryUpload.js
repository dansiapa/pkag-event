/**
 * Upload foto galeri ke Google Drive via jembatan Apps Script.
 *
 * Alur (file TIDAK melewati server API):
 *   1. Minta tiket HMAC ke backend          -> POST /gallery/upload/init
 *   2. Browser unggah base64 LANGSUNG ke Apps Script Web App (penyimpan ke Drive)
 *   3. Backend verifikasi file di Drive     -> POST /gallery/upload/complete
 *
 * Pola retry/fallback disalin dari alur upload form publik karena keduanya
 * memakai jembatan yang sama (Kode.gs).
 */
import api from './api';
import { putToSignedUrl } from './gcsUpload';

const toBase64 = (file) => new Promise((res, rej) => {
  const reader = new FileReader();
  reader.onload = () => res(String(reader.result).split(',')[1] || '');
  reader.onerror = () => rej(new Error('Gagal membaca file'));
  reader.readAsDataURL(file);
});

/**
 * Unggah satu file ke jembatan Apps Script.
 *
 * CATATAN: `file` HARUS menjadi parameter. Fungsi ini berada di module scope,
 * sehingga tidak punya akses ke `file` lewat closure seperti versi yang ada di
 * dalam uploadFormFile() pada FormPage.jsx. Kalau `file` diambil dari scope
 * luar, hasilnya ReferenceError: file is not defined.
 */
const putToBridge = (file, uploadUrl, ticket, withProgress = true) => new Promise((resolve, reject) => {
  if (!file) {
    reject(new Error('File tidak valid atau sudah dihapus. Pilih ulang file-nya.'));
    return;
  }
  const xhr = new XMLHttpRequest();
  xhr.open('POST', uploadUrl);
  if (withProgress) {
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgressCb) onProgressCb(Math.round((e.loaded / e.total) * 90));
    };
  }
  xhr.onload = () => {
    try {
      const ct = xhr.getResponseHeader('Content-Type') || '';
      const bodyText = ct.includes('json') ? xhr.responseText
        : String(xhr.responseText).replace(/^[\s\S]*?(?=\{)/, ''); // buang padding HTML/JSONP
      const data = JSON.parse(bodyText);
      if (!data.ok) return reject(new Error(data.error || 'Upload ke Drive gagal'));
      resolve(data);
    } catch {
      reject(new Error('Respons tidak valid dari layanan upload'));
    }
  };
  xhr.onerror = () => reject(new Error('Koneksi ke layanan upload gagal'));
  toBase64(file).then((b64) => {
    const fd = new FormData();
    fd.append('ticket', ticket);
    fd.append('file_b64', b64);
    xhr.send(fd);
  }).catch(reject);
});

// Progress callback modul (di-set sekali oleh pemanggil).
let onProgressCb = null;
export function setGalleryUploadProgress(fn) { onProgressCb = fn; }

// Retry dengan jeda bertambah — koneksi HP ke Apps Script sering tidak stabil.
const attempt = async (fn, tries) => {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (err) {
      lastErr = err;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
};

/**
 * Upload satu foto galeri.
 * @returns metadata item galeri dari backend (id, image_path, image_full, ...)
 */
export async function uploadGalleryImage({ file, title_id, title_en, description_id, description_en, display_order }) {
  if (!file) throw new Error('Pilih gambar terlebih dahulu');

  const init = async () => {
    const r = await api.post('/gallery/upload/init', {
      file_name: file.name || 'foto.jpg',
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
    });
    return r.data.data;
  };

  onProgressCb?.(2);
  const initd = await attempt(() => init(), 3);
  onProgressCb?.(8);

  // GCS: PUT langsung ke bucket via signed URL, lalu backend verifikasi & simpan.
  if (initd.method === 'gcs') {
    const prog = (p) => onProgressCb?.(Math.max(8, p));
    let target = initd;
    try {
      await attempt(() => putToSignedUrl(file, target, prog), 3);
    } catch {
      target = await init(); // URL mungkin kedaluwarsa
      await putToSignedUrl(file, target, prog);
    }
    onProgressCb?.(96);
    const meta = await attempt(async () => {
      const r = await api.post('/gallery/upload/complete', {
        object: target.object,
        file_name: file.name,
        title_id, title_en, description_id, description_en, display_order,
      });
      return r.data.data;
    }, 3);
    onProgressCb?.(100);
    return meta;
  }

  // Upload: 3x dengan progress, lalu 1x TANPA listener (beberapa browser
  // menolak CORS preflight ketika listener progress dipasang).
  const uploadOnce = (withProgress) => putToBridge(file, initd.upload_url, initd.ticket, withProgress);
  let uploaded;
  try {
    uploaded = await attempt(() => uploadOnce(true), 3);
  } catch {
    try {
      uploaded = await uploadOnce(false);
    } catch {
      // Tiket lama mungkin kedaluwarsa -> minta tiket baru lalu ulangi sekali.
      const retryInit = await init();
      uploaded = await putToBridge(file, retryInit.upload_url, retryInit.ticket, false);
    }
  }
  onProgressCb?.(96);

  const complete = async () => {
    const r = await api.post('/gallery/upload/complete', {
      drive_file_id: uploaded.drive_file_id,
      name: uploaded.name,
      mime_type: uploaded.mime_type,
      size: uploaded.size,
      view_link: uploaded.view_link,
      title_id,
      title_en,
      description_id,
      description_en,
      display_order,
    });
    return r.data.data;
  };

  const meta = await attempt(() => complete(), 3);
  onProgressCb?.(100);
  return meta;
}