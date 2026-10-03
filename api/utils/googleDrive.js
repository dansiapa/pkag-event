/**
 * Util Google Drive via Service Account (JWT) — TANPA dependensi eksternal.
 *
 * Peran util ini pada arsitektur "jembatan Apps Script" (Gmail pribadi):
 *  - Membuat access token untuk VERIFIKASI file yang sudah terupload.
 *    Service account memiliki izin writer pada folder root, sehingga bisa
 *    membaca metadata file yang dibuat oleh Apps Script di dalamnya.
 *  - File besar TIDAK melewati server ini; browser mengunggah langsung ke
 *    Apps Script Web App yang berjalan atas akun Google pemilik folder.
 */
import crypto from 'crypto';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const SCOPE = 'https://www.googleapis.com/auth/drive';

const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '';
let privateKey = process.env.GOOGLE_PRIVATE_KEY || '';
if (privateKey.includes('\\n')) privateKey = privateKey.replace(/\\n/g, '\n');
// Folder tujuan di-hardcode sebagai default (nilai env tetap menangkap bila ada)
const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || '1dMFMLRMvgY8vrjMZGAjTMa18PrODNOrn';

let cachedToken = null; // { token, expiresAt }

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function isDriveConfigured() {
  return Boolean(email && privateKey && rootFolderId);
}

/** Access token dengan cache (JWT RS256 -> oauth2.googleapis.com/token). */
export async function getDriveAccessToken() {
  if (!isDriveConfigured()) throw new Error('Google Drive belum dikonfigurasi (env GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY / GOOGLE_DRIVE_FOLDER_ID)');
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60000) return cachedToken.token;

  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const input = `${header}.${claim}`;
  const sig = b64url(crypto.createSign('RSA-SHA256').update(input).sign(privateKey));

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${input}.${sig}` }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error('Gagal auth Google Drive: ' + (data.error_description || data.error));
  cachedToken = { token: data.access_token, expiresAt: Date.now() + (data.expires_in || 3600) * 1000 };
  return cachedToken.token;
}

/**
 * Ambil file Drive (byte) untuk di-proxy / diperiksa.
 * Returns { buffer, mimeType } — melempar err.status dari Drive.
 */
export async function getDriveFileContent(fileId) {
  const token = await getDriveAccessToken();
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    let message = 'Gagal mengambil isi file Drive';
    try {
      const j = await res.json();
      message = j.error?.message || message;
    } catch { /* body bukan JSON */ }
    const e = new Error(message);
    e.status = res.status;
    throw e;
  }
  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    mimeType: res.headers.get('content-type') || 'application/octet-stream',
  };
}

/**
 * Buat file dapat diakses "siapa saja yang memiliki link" (reader).
 *
 * Diperlukan agar galeri publik bisa menampilkannya: thumbnail
 * lh3.googleusercontent.com HANYA bekerja untuk file yang dibagikan lewat
 * link. File ID Drive bersifat acak sehingga tidak bisa ditebak, tetapi file
 * tetap bisa dibuka siapa pun yang memperoleh URL-nya.
 *
 * Diam-diam mengabaikan kegagalan bila izin berbagi tidak diizinkan pada
 * folder — pemanggil tetap menyimpan metadata dan tautan Drive biasa.
 */
export async function setDriveFilePublic(fileId) {
  const token = await getDriveAccessToken();
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    const e = new Error(j.error?.message || 'Gagal mengatur izin berbagi file Drive');
    e.status = res.status;
    throw e;
  }
  return true;
}

/** Hapus file Drive (dipakai saat admin menghapus foto galeri). */
export async function deleteDriveFile(fileId) {
  const token = await getDriveAccessToken();
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 404) {
    const j = await res.json().catch(() => ({}));
    const e = new Error(j.error?.message || 'Gagal menghapus file Drive');
    e.status = res.status;
    throw e;
  }
  return true;
}

/** Ambil metadata file Drive (fields tertentu). Melempar err.status dari Drive. */
export async function getDriveFileMeta(fileId, fields = 'id,name,mimeType,size,parents,trashed,webViewLink') {
  const token = await getDriveAccessToken();
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) {
    const e = new Error(data.error?.message || 'Gagal mengambil metadata Drive');
    e.status = res.status;
    throw e;
  }
  return data;
}

/** True bila file berada langsung di folder root atau di sub-folder di bawahnya. */
export async function isUnderRootFolder(fileId) {
  const meta = await getDriveFileMeta(fileId, 'id,parents');
  const parents = meta.parents || [];
  if (parents.includes(rootFolderId)) return true;
  for (const pid of parents) {
    const p = await getDriveFileMeta(pid, 'id,parents');
    if ((p.parents || []).includes(rootFolderId)) return true;
  }
  return false;
}
