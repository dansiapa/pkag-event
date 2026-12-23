/**
 * Kolom MFA admin — ditambahkan ke tabel `users` dan `absensi_users`.
 * Dipisah dari utils/mfa.js supaya modul database tidak ikut memuat mailer/QR.
 */
export const MFA_COLUMNS = [
  ['mfa_enabled', 'INTEGER DEFAULT 0'],
  ['mfa_secret', 'TEXT'],           // secret TOTP, terenkripsi AES-256-GCM
  ['mfa_last_step', 'INTEGER'],     // langkah TOTP terakhir yang dipakai (anti replay)
  ['mfa_email_code', 'TEXT'],       // hash kode email
  ['mfa_email_expires', 'INTEGER'], // epoch ms
  ['mfa_email_sent_at', 'INTEGER'], // epoch ms (throttle kirim ulang)
  ['mfa_failed', 'INTEGER DEFAULT 0'],
  ['mfa_locked_until', 'INTEGER'],  // epoch ms
];

/** Kolom yang TIDAK boleh ikut terkirim ke frontend. */
export const MFA_PRIVATE_FIELDS = MFA_COLUMNS.map(([c]) => c).filter((c) => c !== 'mfa_enabled');

/** Buang kolom MFA rahasia dari objek user (dipakai oleh sanitizer). */
export function stripMfaFields(user) {
  const out = { ...user };
  for (const f of MFA_PRIVATE_FIELDS) delete out[f];
  if ('mfa_enabled' in out) out.mfa_enabled = Number(out.mfa_enabled) ? 1 : 0;
  return out;
}
