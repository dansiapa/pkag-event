/**
 * MFA (Multi-Factor Authentication) untuk login ADMIN.
 *
 * Dipakai oleh dua login yang terpisah:
 *   - Admin panel event   → tabel `users`          (scope 'event')
 *   - Admin modul absensi → tabel `absensi_users`  (scope 'absensi')
 *
 * Metode:
 *   1. Utama  : TOTP (RFC 6238) — Google/Microsoft Authenticator, Authy, dll.
 *   2. Cadangan: kode 6 digit dikirim ke email admin (via Resend).
 *
 * Alur:
 *   login (password benar) → server membalas { mfa_required, mfa_token }
 *   → POST /auth/mfa/verify { mfa_token, code, method } → token akses biasa.
 *   Admin yang belum mendaftarkan authenticator wajib scan QR dulu (setup),
 *   lalu memasukkan kode pertama untuk mengaktifkan MFA.
 *
 * Keamanan:
 *   - Secret TOTP disimpan terenkripsi (AES-256-GCM), tidak pernah dikirim
 *     ke browser kecuali saat setup.
 *   - Kode TOTP yang sudah dipakai tidak bisa dipakai ulang (mfa_last_step).
 *   - Kode email disimpan sebagai hash, berlaku 5 menit, sekali pakai.
 *   - 5 kode salah → verifikasi MFA dikunci 15 menit.
 *   - mfa_token berumur 5 menit dan hanya berguna untuk langkah verifikasi.
 */

import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { sendMfaCodeEmail, isMailerConfigured } from './mailer.js';

const ISSUER = 'PKAG Event';
const STEP_SECONDS = 30;
const DIGITS = 6;
const CHALLENGE_TTL = '5m';
const EMAIL_CODE_TTL_MS = 5 * 60 * 1000;
const EMAIL_RESEND_MS = 60 * 1000;
const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;

export { MFA_COLUMNS, MFA_PRIVATE_FIELDS, stripMfaFields } from './mfaColumns.js';

/** MFA admin aktif kecuali dimatikan eksplisit (darurat / pengembangan lokal). */
export const isMfaEnforced = () => !/^(1|true|yes)$/i.test(String(process.env.MFA_DISABLED || ''));

const masterSecret = () =>
  process.env.MFA_SECRET || `${process.env.JWT_SECRET || 'pkag-development-secret'}-MFA`;

// ---------------------------------------------------------------- Base32 ----
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0; let value = 0; const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

// ------------------------------------------------------------------ TOTP ----
function hotp(secretB32, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secretB32)).update(buf).digest();
  const off = h[h.length - 1] & 0x0f;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 10 ** DIGITS).padStart(DIGITS, '0');
}

const currentStep = () => Math.floor(Date.now() / 1000 / STEP_SECONDS);

/**
 * Cocokkan kode TOTP (toleransi ±1 langkah = ±30 detik untuk jam HP yang
 * sedikit meleset). Mengembalikan nomor langkah yang cocok, atau null.
 * Langkah <= lastStep ditolak supaya kode yang sama tidak bisa dipakai ulang.
 */
export function verifyTotp(secretB32, code, lastStep = 0) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const now = currentStep();
  for (const s of [now - 1, now, now + 1]) {
    if (s <= Number(lastStep || 0)) continue;
    const expected = hotp(secretB32, s);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(c))) return s;
  }
  return null;
}

export const generateTotpSecret = () => base32Encode(crypto.randomBytes(20));

// ------------------------------------------------------------ Enkripsi ----
const encKey = () => crypto.createHash('sha256').update(`${masterSecret()}:enc`).digest();

export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function decryptSecret(stored) {
  try {
    const [v, iv, tag, data] = String(stored || '').split(':');
    if (v !== 'v1') return null;
    const d = crypto.createDecipheriv('aes-256-gcm', encKey(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ Email OTP ----
const hashEmailCode = (userId, scope, code) =>
  crypto.createHmac('sha256', `${masterSecret()}:email`).update(`${scope}:${userId}:${code}`).digest('hex');

/** a***@domain.com — petunjuk email tanpa membocorkan alamat lengkap. */
export function maskEmail(email) {
  const s = String(email || '');
  const at = s.indexOf('@');
  if (at < 1) return null;
  return `${s[0]}${'*'.repeat(Math.max(2, Math.min(6, at - 1)))}${s.slice(at)}`;
}

// ---------------------------------------------------------- Challenge ----
const signChallenge = (user, scope) =>
  jwt.sign({ uid: user.id, scope, purpose: 'mfa' }, `${masterSecret()}:challenge`, { expiresIn: CHALLENGE_TTL });

function readChallenge(token, scope) {
  try {
    const p = jwt.verify(String(token || ''), `${masterSecret()}:challenge`);
    if (p.purpose !== 'mfa' || p.scope !== scope || !p.uid) return null;
    return p;
  } catch {
    return null;
  }
}

/** Apakah user ini wajib MFA? Saat ini: semua role admin. */
export const requiresMfa = (user) => isMfaEnforced() && user?.role === 'admin';

/**
 * Factory alur MFA untuk satu tabel user.
 *
 * opts:
 *   db         — wrapper DB (punya .prepare(sql).get/run)
 *   table      — 'users' | 'absensi_users'
 *   scope      — 'event' | 'absensi'
 *   issueLogin — async (user, req) => objek `data` respons login sukses
 */
export function createMfaFlow({ db, table, scope, issueLogin }) {
  const getUser = (id) => db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);

  const lockedMessage = (until) =>
    `Terlalu banyak kode salah. Verifikasi MFA dikunci, coba lagi ${Math.max(1, Math.ceil((until - Date.now()) / 60000))} menit lagi`;

  /**
   * Dipanggil oleh route login SETELAH password terbukti benar.
   * Mengembalikan objek `data` untuk respons login (mfa_required = true).
   */
  async function startChallenge(user) {
    const lockedUntil = Number(user.mfa_locked_until || 0);
    if (lockedUntil > Date.now()) {
      const err = new Error(lockedMessage(lockedUntil));
      err.status = 423;
      throw err;
    }

    const enabled = Number(user.mfa_enabled) === 1 && !!decryptSecret(user.mfa_secret);
    const data = {
      mfa_required: true,
      mfa_setup: !enabled,
      mfa_token: signChallenge(user, scope),
      email_available: enabled && !!user.email && isMailerConfigured(),
      email_hint: enabled ? maskEmail(user.email) : null,
    };

    if (!enabled) {
      // Pendaftaran authenticator: secret baru tiap kali login sebelum aktif.
      const secret = generateTotpSecret();
      await db.prepare(`UPDATE ${table} SET mfa_enabled = 0, mfa_secret = ?, mfa_last_step = NULL WHERE id = ?`)
        .run(encryptSecret(secret), user.id);
      const label = `${ISSUER}${scope === 'absensi' ? ' Absensi' : ''}:${user.username}`;
      const otpauth = `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}`
        + `&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
      data.setup = {
        secret,
        otpauth_url: otpauth,
        qr: await QRCode.toDataURL(otpauth, { margin: 1, width: 220 }),
      };
    }
    return data;
  }

  async function registerFailure(user) {
    const failed = Number(user.mfa_failed || 0) + 1;
    if (failed >= MAX_FAILED) {
      const until = Date.now() + LOCK_MS;
      await db.prepare(`UPDATE ${table} SET mfa_failed = 0, mfa_locked_until = ?, mfa_email_code = NULL WHERE id = ?`)
        .run(until, user.id);
      return { status: 423, message: lockedMessage(until) };
    }
    await db.prepare(`UPDATE ${table} SET mfa_failed = ? WHERE id = ?`).run(failed, user.id);
    return { status: 400, message: `Kode salah. Sisa percobaan: ${MAX_FAILED - failed}` };
  }

  /** Muat & validasi user dari mfa_token. Mengembalikan { user } atau { status, message }. */
  async function loadFromChallenge(token) {
    const p = readChallenge(token, scope);
    if (!p) return { status: 401, message: 'Sesi verifikasi kedaluwarsa. Silakan login ulang', code: 'MFA_EXPIRED' };
    const user = await getUser(p.uid);
    if (!user || !Number(user.is_active) || user.role !== 'admin') {
      return { status: 401, message: 'Akun tidak valid. Silakan login ulang', code: 'MFA_EXPIRED' };
    }
    const lockedUntil = Number(user.mfa_locked_until || 0);
    if (lockedUntil > Date.now()) return { status: 423, message: lockedMessage(lockedUntil) };
    return { user };
  }

  const fail = (res, r) => res.status(r.status).json({ success: false, message: r.message, ...(r.code ? { code: r.code } : {}) });

  /** POST .../mfa/verify — body: { mfa_token, code, method: 'totp' | 'email' } */
  async function verifyHandler(req, res) {
    try {
      const loaded = await loadFromChallenge(req.body?.mfa_token);
      if (!loaded.user) return fail(res, loaded);
      const { user } = loaded;
      const method = req.body?.method === 'email' ? 'email' : 'totp';
      const code = String(req.body?.code || '').replace(/\s/g, '');
      const enabled = Number(user.mfa_enabled) === 1;

      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ success: false, message: 'Masukkan kode 6 digit' });
      }

      if (method === 'email') {
        if (!enabled) return res.status(400).json({ success: false, message: 'Selesaikan pendaftaran authenticator terlebih dahulu' });
        const valid = user.mfa_email_code
          && Number(user.mfa_email_expires || 0) > Date.now()
          && crypto.timingSafeEqual(Buffer.from(user.mfa_email_code), Buffer.from(hashEmailCode(user.id, scope, code)));
        if (!valid) return fail(res, await registerFailure(user));
        await db.prepare(`UPDATE ${table} SET mfa_email_code = NULL, mfa_email_expires = NULL, mfa_failed = 0 WHERE id = ?`)
          .run(user.id);
      } else {
        const secret = decryptSecret(user.mfa_secret);
        if (!secret) return res.status(401).json({ success: false, message: 'Sesi verifikasi tidak valid. Silakan login ulang', code: 'MFA_EXPIRED' });
        const step = verifyTotp(secret, code, user.mfa_last_step);
        if (step === null) return fail(res, await registerFailure(user));
        await db.prepare(`UPDATE ${table} SET mfa_enabled = 1, mfa_last_step = ?, mfa_failed = 0 WHERE id = ?`)
          .run(step, user.id);
      }

      const data = await issueLogin(await getUser(user.id), req);
      res.json({
        success: true,
        message: enabled ? 'Verifikasi berhasil' : 'Authenticator terdaftar. MFA aktif',
        data,
      });
    } catch (err) {
      console.error(`[MFA:${scope}] verify error:`, err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  /** POST .../mfa/email — body: { mfa_token }. Kirim kode cadangan ke email admin. */
  async function emailHandler(req, res) {
    try {
      const loaded = await loadFromChallenge(req.body?.mfa_token);
      if (!loaded.user) return fail(res, loaded);
      const { user } = loaded;

      if (Number(user.mfa_enabled) !== 1) {
        return res.status(400).json({ success: false, message: 'Kode email hanya untuk admin yang sudah mengaktifkan authenticator' });
      }
      if (!user.email) return res.status(400).json({ success: false, message: 'Akun ini belum punya alamat email' });
      if (!isMailerConfigured()) return res.status(503).json({ success: false, message: 'Pengiriman email belum dikonfigurasi di server' });

      const wait = Number(user.mfa_email_sent_at || 0) + EMAIL_RESEND_MS - Date.now();
      if (wait > 0) {
        return res.status(429).json({ success: false, message: `Tunggu ${Math.ceil(wait / 1000)} detik sebelum kirim ulang` });
      }

      const code = String(crypto.randomInt(0, 10 ** DIGITS)).padStart(DIGITS, '0');
      const now = Date.now();
      await db.prepare(`UPDATE ${table} SET mfa_email_code = ?, mfa_email_expires = ?, mfa_email_sent_at = ? WHERE id = ?`)
        .run(hashEmailCode(user.id, scope, code), now + EMAIL_CODE_TTL_MS, now, user.id);

      const sent = await sendMfaCodeEmail({
        to: user.email,
        fullName: user.full_name,
        code,
        context: scope === 'absensi' ? 'Admin Absensi PKAG' : 'Admin Panel PKAG Event',
      });
      if (!sent.sent) {
        return res.status(502).json({ success: false, message: 'Gagal mengirim email. Coba lagi atau gunakan authenticator' });
      }
      res.json({ success: true, message: `Kode dikirim ke ${maskEmail(user.email)}. Berlaku 5 menit` });
    } catch (err) {
      console.error(`[MFA:${scope}] email error:`, err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  return { startChallenge, verifyHandler, emailHandler };
}
