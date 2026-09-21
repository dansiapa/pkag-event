/**
 * Sesi login (kontrol multi-login).
 *
 * Model:
 *  - Setiap login membuat 1 baris di user_sessions (session_id di dalam JWT,
 *    hash token disimpan untuk pencocokan cepat & aman).
 *  - users.multi_login = 0 -> login baru MENGHAPUS semua sesi lama user itu,
 *    sehingga perangkat lama otomatis logout pada request berikutnya.
 *  - users.multi_login = 1 -> sesi lama dibiarkan (boleh banyak perangkat).
 *  - Admin bisa memaksa logout semua perangkat user via revokeAllSessions().
 */
import crypto from 'crypto';
import db from '../database/db.js';

export const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/** Perkiraan waktu kedaluwarsa sesi (mengikuti umur refresh token). */
function expiryFromNow() {
  const days = parseInt(String(process.env.JWT_REFRESH_EXPIRES_IN || '7d').replace(/\D/g, '')) || 7;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

/** Hapus semua sesi milik user (dipakai saat multi_login=0 atau admin "logout semua"). */
export async function revokeUserSessions(userId) {
  try {
    const res = await db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(userId);
    return res.changes || 0;
  } catch (e) {
    console.error('revokeUserSessions error:', e.message);
    return 0;
  }
}

/**
 * Catat sesi login baru, hormati kebijakan multi_login user.
 * @returns session_id yang harus ditanam ke JWT
 */
export async function createSession(user, token, req = {}) {
  const sessionId = crypto.randomUUID();

  // multi_login OFF -> putuskan sesi lama lebih dulu (hanya 1 perangkat aktif)
  if (!Number(user.multi_login)) {
    await revokeUserSessions(user.id);
  }

  const userAgent = String(req.headers?.['user-agent'] || '').slice(0, 300) || null;
  const ip = String(req.headers?.['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 60) || null;

  try {
    await db.prepare(`
      INSERT INTO user_sessions (user_id, session_id, token_hash, user_agent, ip, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(user.id, sessionId, hashToken(token), userAgent, ip, expiryFromNow());
  } catch (e) {
    console.error('createSession error:', e.message);
    // Jangan gagalkan login hanya karena pencatatan sesi bermasalah
  }

  return sessionId;
}

/** Sesi masih aktif? (ada di DB dan belum kedaluwarsa) */
export async function isSessionActive(sessionId) {
  if (!sessionId) return true; // token lama (sebelum fitur ini) tetap dihormati
  try {
    const row = await db.prepare('SELECT id, expires_at FROM user_sessions WHERE session_id = ?').get(sessionId);
    if (!row) return false;
    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      await db.prepare('DELETE FROM user_sessions WHERE session_id = ?').run(sessionId);
      return false;
    }
    return true;
  } catch (e) {
    console.error('isSessionActive error:', e.message);
    return true; // fail-open: gangguan DB jangan mengunci semua pengguna
  }
}

/** Jumlah sesi aktif per user (untuk ditampilkan di admin). */
export async function countActiveSessions() {
  try {
    const rows = await db.prepare('SELECT user_id, COUNT(*) AS total FROM user_sessions GROUP BY user_id').all();
    const map = {};
    rows.forEach(r => { map[r.user_id] = Number(r.total); });
    return map;
  } catch (e) {
    console.error('countActiveSessions error:', e.message);
    return {};
  }
}

/** Perbarui hash token sesi (dipakai saat refresh token diterbitkan token baru). */
export async function updateSessionToken(sessionId, token) {
  try {
    await db.prepare('UPDATE user_sessions SET token_hash = ?, last_seen_at = CURRENT_TIMESTAMP WHERE session_id = ?')
      .run(hashToken(token), sessionId);
  } catch (e) {
    console.error('updateSessionToken error:', e.message);
  }
}

/** Sesi terakhir tersimpan untuk session_id (untuk validasi refresh token). */
export async function getSession(sessionId) {
  try {
    return await db.prepare('SELECT * FROM user_sessions WHERE session_id = ?').get(sessionId);
  } catch (e) {
    console.error('getSession error:', e.message);
    return null;
  }
}
