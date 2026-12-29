/**
 * Google Cloud Storage via Service Account (JWT) — TANPA dependensi eksternal.
 *
 * Dipakai untuk poster event (pengganti Cloudinary). Env:
 *   GCS_BUCKET     - nama bucket, mis: pkag-event-files                (wajib)
 *   GCS_PUBLIC_URL - base URL publik file (opsional). Default:
 *                    https://storage.googleapis.com/<bucket>
 *                    Isi bila memakai Cloud CDN / domain sendiri.
 *   GCS_SERVICE_ACCOUNT_EMAIL / GCS_PRIVATE_KEY (opsional) - kredensial khusus GCS.
 *                    Bila kosong memakai GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY.
 *
 * Bucket harus bisa dibaca publik (poster tampil di halaman publik):
 *   gcloud storage buckets add-iam-policy-binding gs://<bucket> \
 *     --member=allUsers --role=roles/storage.objectViewer
 * Service account butuh role "Storage Object Admin" pada bucket tersebut.
 */
import crypto from 'crypto';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/devstorage.read_write';
const API = 'https://storage.googleapis.com/storage/v1';
const UPLOAD_API = 'https://storage.googleapis.com/upload/storage/v1';

const bucket = process.env.GCS_BUCKET || '';
const email = process.env.GCS_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '';
let privateKey = process.env.GCS_PRIVATE_KEY || process.env.GOOGLE_PRIVATE_KEY || '';
if (privateKey.includes('\\n')) privateKey = privateKey.replace(/\\n/g, '\n');

const publicBase = (process.env.GCS_PUBLIC_URL || (bucket ? `https://storage.googleapis.com/${bucket}` : ''))
  .replace(/\/+$/, '');

let cachedToken = null; // { token, expiresAt }

const b64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

export function isGcsConfigured() {
  return Boolean(bucket && email && privateKey);
}

async function getAccessToken() {
  if (!isGcsConfigured()) {
    throw new Error('GCS belum dikonfigurasi (env GCS_BUCKET / GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY)');
  }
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
  const data = await res.json().catch(() => ({}));
  if (!data.access_token) throw new Error('Gagal auth GCS: ' + (data.error_description || data.error || res.status));
  cachedToken = { token: data.access_token, expiresAt: Date.now() + (data.expires_in || 3600) * 1000 };
  return cachedToken.token;
}

async function gcsError(res, fallback) {
  const j = await res.json().catch(() => ({}));
  const e = new Error(j.error?.message || `${fallback} (HTTP ${res.status})`);
  e.status = res.status;
  return e;
}

/** URL publik untuk objek `name`. */
export function gcsPublicUrl(name) {
  return `${publicBase}/${name.split('/').map(encodeURIComponent).join('/')}`;
}

/** Ambil nama objek dari URL publik bucket ini (null bila bukan milik bucket ini). */
export function gcsObjectNameFromUrl(url) {
  if (!url || !publicBase) return null;
  const prefix = `${publicBase}/`;
  if (!url.startsWith(prefix)) return null;
  try {
    return url.slice(prefix.length).split('?')[0].split('/').map(decodeURIComponent).join('/');
  } catch {
    return null;
  }
}

/**
 * Upload buffer sebagai objek `name`.
 * Returns { name, url }.
 */
export async function uploadToGcs(buffer, name, contentType = 'application/octet-stream', {
  cacheControl = 'public, max-age=31536000, immutable',
} = {}) {
  const token = await getAccessToken();
  // Multipart: metadata (contentType, cacheControl) + isi file dalam satu request
  const boundary = `pkag-${crypto.randomBytes(12).toString('hex')}`;
  const meta = JSON.stringify({ name, contentType, cacheControl });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`),
    buffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  const res = await fetch(`${UPLOAD_API}/b/${encodeURIComponent(bucket)}/o?uploadType=multipart`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) throw await gcsError(res, 'Gagal upload ke GCS');
  return { name, url: gcsPublicUrl(name) };
}

/** Hapus objek `name`. Objek yang sudah tidak ada dianggap sukses. */
export async function deleteFromGcs(name) {
  const token = await getAccessToken();
  const res = await fetch(`${API}/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(name)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 404) throw await gcsError(res, 'Gagal menghapus objek GCS');
  return true;
}
