/**
 * Tiket upload ber-keamanan HMAC untuk jembatan Apps Script.
 *
 * Format : base64(json) + "." + base64(hmac-sha256(json, APPS_SCRIPT_SECRET))
 * Browser tidak pernah melihat secret — hanya tiket berbatas waktu (10 menit)
 * yang mengikat ke satu field form + nama file + ukuran + sub-folder tujuan.
 * Apps Script memverifikasi signature dengan algoritma yang sama persis.
 */
import crypto from 'crypto';

// Secret WAJIB dari env (tidak ada nilai default di kode — CWE-798).
// Nilainya harus sama dengan Script Property UPLOAD_SECRET di Apps Script.
// Minimal 32 karakter; buat dengan: openssl rand -hex 32
const secret = String(process.env.APPS_SCRIPT_SECRET || '').trim();
const MIN_SECRET_LENGTH = 32;

export function isUploadBridgeConfigured() {
  return Boolean(secret.length >= MIN_SECRET_LENGTH && process.env.APPS_SCRIPT_UPLOAD_URL);
}

export function createUploadTicket(data) {
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error('APPS_SCRIPT_SECRET belum diisi (minimal 32 karakter)');
  }
  const payload = Buffer.from(JSON.stringify(data), 'utf8').toString('base64');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64');
  return `${payload}.${sig}`;
}

/** Verifikasi tiket dengan algoritma yang sama seperti di Apps Script (untuk test). */
export function verifyUploadTicket(ticket) {
  if (secret.length < MIN_SECRET_LENGTH) return null;
  const [payload, sig] = String(ticket || '').split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64');
  const a = Buffer.from(sig, 'base64');
  const b = Buffer.from(expected, 'base64');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}
