/**
 * Autentikasi & otorisasi modul ABSENSI.
 *
 * TERPISAH TOTAL dari aplikasi event utama:
 *  - Memakai JWT secret sendiri (ABSENSI_JWT_SECRET). Bila env itu tidak
 *    diisi, secret diturunkan dari JWT_SECRET + suffix sehingga token
 *    aplikasi utama TIDAK PERNAH valid di modul absensi, dan sebaliknya.
 *  - Memverifikasi sesi pada tabel `absensi_sessions`.
 */

import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import absensiDb from '../database/absensiDb.js';
import { wibStamp } from '../utils/wib.js';

const ABSENSI_JWT_SECRET =
  process.env.ABSENSI_JWT_SECRET ||
  `${process.env.JWT_SECRET || 'pkag-development-secret'}-ABSENSI-ISOLATED-MODULE`;

const ACCESS_EXPIRES = process.env.ABSENSI_JWT_EXPIRES_IN || '12h';
const REFRESH_EXPIRES = process.env.ABSENSI_JWT_REFRESH_EXPIRES_IN || '7d';

// Role hierarchy modul absensi: admin > koordinator > anggota
const ABSENSI_ROLE_LEVEL = { admin: 3, koordinator: 2, anggota: 1 };

const tokenBlacklist = new Set();

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/** Apakah role termasuk pengguna modul absensi? */
export function isAbsensiRole(role) {
  return Object.prototype.hasOwnProperty.call(ABSENSI_ROLE_LEVEL, String(role));
}

export function absensiHasMinRole(role, required) {
  return (ABSENSI_ROLE_LEVEL[String(role)] || 0) >= (ABSENSI_ROLE_LEVEL[String(required)] || 0);
}

/** Buang kolom sensitif sebelum dikirim ke frontend. */
export function sanitizeAbsensiUser(user) {
  if (!user) return null;
  const { password_hash, login_attempts, locked_until, ...safe } = user;
  return {
    ...safe,
    is_active: Number(safe.is_active) ? 1 : 0,
    must_change_password: Number(safe.must_change_password) ? 1 : 0,
    multi_login: Number(safe.multi_login) ? 1 : 0,
  };
}

export function generateAbsensiToken(user, sessionId = null) {
  const payload = {
    id: user.id,
    username: user.username,
    role: user.role,
    fullName: user.full_name,
    scope: 'absensi',
    iat: Math.floor(Date.now() / 1000),
  };
  if (sessionId) payload.sid = sessionId;
  return jwt.sign(payload, ABSENSI_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: ACCESS_EXPIRES,
    notBefore: 0,
  });
}

export function generateAbsensiRefreshToken(user, sessionId = null) {
  const payload = {
    id: user.id,
    type: 'absensi-refresh',
    scope: 'absensi',
    iat: Math.floor(Date.now() / 1000),
  };
  if (sessionId) payload.sid = sessionId;
  return jwt.sign(payload, ABSENSI_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: REFRESH_EXPIRES,
  });
}

export function verifyAbsensiRefreshToken(token) {
  try {
    const decoded = jwt.verify(token, ABSENSI_JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded.type !== 'absensi-refresh' || decoded.scope !== 'absensi') return null;
    return decoded;
  } catch {
    return null;
  }
}

export function revokeAbsensiToken(token) {
  tokenBlacklist.add(token);
  setTimeout(() => tokenBlacklist.delete(token), 24 * 60 * 60 * 1000);
}

function expiryFromNow() {
  const days = parseInt(String(REFRESH_EXPIRES).replace(/\D/g, ''), 10) || 7;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

/** Catat sesi login absensi (kontrol multi-login per pengguna). */
export async function createAbsensiSession(user, token, req) {
  const sessionId = crypto.randomUUID();
  try {
    if (!Number(user.multi_login)) {
      await absensiDb.prepare('DELETE FROM absensi_sessions WHERE user_id = ?').run(user.id);
    }
    const now = wibStamp();
    await absensiDb.prepare(`
      INSERT INTO absensi_sessions (user_id, session_id, token_hash, user_agent, ip, created_at, last_seen_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      user.id,
      sessionId,
      hashToken(token),
      String(req?.headers?.['user-agent'] || '').slice(0, 200),
      String(req?.ip || req?.headers?.['x-forwarded-for'] || '').slice(0, 60),
      now.datetime,
      now.datetime,
      expiryFromNow(),
    );
  } catch (e) {
    console.error('[ABSENSI] createSession error:', e.message);
  }
  return sessionId;
}

export async function isAbsensiSessionActive(sessionId) {
  if (!sessionId) return true;
  try {
    const row = await absensiDb.prepare('SELECT session_id FROM absensi_sessions WHERE session_id = ?').get(sessionId);
    return Boolean(row);
  } catch {
    return true; // fail-open: gangguan DB jangan mengunci semua pengguna
  }
}

export async function updateAbsensiSessionToken(sessionId, token) {
  if (!sessionId) return;
  try {
    await absensiDb.prepare('UPDATE absensi_sessions SET token_hash = ?, last_seen_at = ? WHERE session_id = ?')
      .run(hashToken(token), wibStamp().datetime, sessionId);
  } catch (e) {
    console.error('[ABSENSI] updateSessionToken error:', e.message);
  }
}

/** Middleware: verifikasi token absensi. */
export async function authenticateAbsensi(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = (authHeader && authHeader.split(' ')[1]) || req.query.token;

  if (!token) {
    return res.status(401).json({ success: false, message: 'Token absensi diperlukan' });
  }
  if (tokenBlacklist.has(token)) {
    return res.status(401).json({ success: false, message: 'Token sudah dicabut' });
  }

  try {
    const decoded = jwt.verify(token, ABSENSI_JWT_SECRET, {
      algorithms: ['HS256'],
      complete: true,
    }).payload;

    if (!decoded.id || !decoded.role) throw new Error('Invalid token structure');
    // Token dari aplikasi event tidak akan punya scope absensi
    if (decoded.scope && decoded.scope !== 'absensi') throw new Error('Wrong scope');

    if (decoded.sid && !(await isAbsensiSessionActive(decoded.sid))) {
      return res.status(401).json({
        success: false,
        message: 'Sesi berakhir: akun ini login di perangkat lain',
        code: 'SESSION_REVOKED',
      });
    }

    req.absensiUser = decoded;
    req.absensiToken = token;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token kedaluwarsa', code: 'TOKEN_EXPIRED' });
    }
    return res.status(403).json({ success: false, message: 'Token absensi tidak valid' });
  }
}

/** Middleware: butuh minimal role tertentu (admin > koordinator > anggota). */
export function requireAbsensiRole(minRole) {
  return (req, res, next) => {
    if (!absensiHasMinRole(req.absensiUser?.role, minRole)) {
      return res.status(403).json({
        success: false,
        message: `Akses ditolak: butuh peran minimal "${minRole}"`,
      });
    }
    next();
  };
}

export const requireAbsensiAdmin = requireAbsensiRole('admin');
export const requireAbsensiKoordinator = requireAbsensiRole('koordinator');

export default authenticateAbsensi;
