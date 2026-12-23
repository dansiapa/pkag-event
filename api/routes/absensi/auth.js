/**
 * Auth modul ABSENSI — /api/absensi/auth/*
 * Login terpisah dari aplikasi event: akun pada tabel absensi_users.
 */

import express from 'express';
import bcrypt from 'bcryptjs';
import absensiDb from '../../database/absensiDb.js';
import {
  generateAbsensiToken,
  generateAbsensiRefreshToken,
  verifyAbsensiRefreshToken,
  createAbsensiSession,
  isAbsensiSessionActive,
  updateAbsensiSessionToken,
  revokeAbsensiToken,
  sanitizeAbsensiUser,
  authenticateAbsensi,
} from '../../middleware/absensiAuth.js';
import { wibStamp } from '../../utils/wib.js';
import { mfaLimiter } from '../../middleware/rateLimiter.js';
import { createMfaFlow, requiresMfa } from '../../utils/mfa.js';

const router = express.Router();

const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

/** Terbitkan sesi + token login (login biasa dan setelah MFA lolos). */
async function issueLogin(user, req) {
  const sessionId = await createAbsensiSession(user, 'pending', req);
  const accessToken = generateAbsensiToken(user, sessionId);
  const refreshToken = generateAbsensiRefreshToken(user, sessionId);
  await updateAbsensiSessionToken(sessionId, accessToken);
  return {
    user: sanitizeAbsensiUser(user),
    accessToken,
    refreshToken,
    server_time: wibStamp(),
  };
}

const mfa = createMfaFlow({ db: absensiDb, table: 'absensi_users', scope: 'absensi', issueLogin });

// POST /api/absensi/auth/mfa/verify — langkah ke-2 login admin absensi
router.post('/mfa/verify', mfaLimiter, mfa.verifyHandler);

// POST /api/absensi/auth/mfa/email — kirim kode cadangan ke email admin
router.post('/mfa/email', mfaLimiter, mfa.emailHandler);

// POST /api/absensi/auth/login
router.post('/login', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username dan password wajib diisi' });
    }
    if (username.length > 50 || password.length > 128) {
      return res.status(400).json({ success: false, message: 'Input tidak valid' });
    }

    const user = await absensiDb
      .prepare('SELECT * FROM absensi_users WHERE username = ? COLLATE NOCASE')
      .get(username);

    if (!user) {
      return res.status(401).json({ success: false, message: 'Username atau password salah' });
    }

    // Kunci akun setelah percobaan gagal berulang (kecuali admin)
    if (user.role !== 'admin' && user.locked_until) {
      const lockUntil = new Date(String(user.locked_until).replace(' ', 'T') + '+07:00');
      if (lockUntil > new Date()) {
        const mins = Math.max(1, Math.ceil((lockUntil - new Date()) / 60000));
        return res.status(423).json({ success: false, message: `Akun terkunci. Coba lagi ${mins} menit lagi` });
      }
    }

    if (!Number(user.is_active)) {
      return res.status(403).json({ success: false, message: 'Akun dinonaktifkan. Hubungi admin/koordinator' });
    }

    const ok = await bcrypt.compare(password, user.password_hash);

    if (!ok) {
      if (user.role !== 'admin') {
        const attempts = Number(user.login_attempts || 0) + 1;
        if (attempts >= MAX_LOGIN_ATTEMPTS) {
          const until = wibStamp(new Date(Date.now() + LOCKOUT_MS)).datetime;
          await absensiDb
            .prepare('UPDATE absensi_users SET login_attempts = ?, locked_until = ? WHERE id = ?')
            .run(attempts, until, user.id);
          return res.status(423).json({ success: false, message: 'Terlalu banyak percobaan. Akun terkunci 15 menit' });
        }
        await absensiDb.prepare('UPDATE absensi_users SET login_attempts = ? WHERE id = ?').run(attempts, user.id);
      }
      return res.status(401).json({ success: false, message: 'Username atau password salah' });
    }

    // Reset penghitung percobaan gagal
    await absensiDb
      .prepare('UPDATE absensi_users SET login_attempts = 0, locked_until = NULL WHERE id = ?')
      .run(user.id);

    // Admin wajib MFA: token akses diterbitkan setelah kode terverifikasi.
    if (requiresMfa(user)) {
      try {
        const data = await mfa.startChallenge(user);
        return res.json({ success: true, message: 'Masukkan kode verifikasi', data });
      } catch (e) {
        if (e.status) return res.status(e.status).json({ success: false, message: e.message });
        throw e;
      }
    }

    res.json({
      success: true,
      message: 'Login absensi berhasil',
      data: await issueLogin(user, req),
    });
  } catch (err) {
    console.error('[ABSENSI] login error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/absensi/auth/refresh
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) {
      return res.status(400).json({ success: false, message: 'Refresh token diperlukan' });
    }

    const decoded = verifyAbsensiRefreshToken(refreshToken);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Refresh token tidak valid' });
    }
    if (decoded.sid && !(await isAbsensiSessionActive(decoded.sid))) {
      return res.status(401).json({ success: false, message: 'Sesi sudah berakhir, login kembali', code: 'SESSION_REVOKED' });
    }

    const user = await absensiDb
      .prepare('SELECT * FROM absensi_users WHERE id = ? AND is_active = 1')
      .get(decoded.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Pengguna tidak ditemukan' });
    }

    const accessToken = generateAbsensiToken(user, decoded.sid || null);
    if (decoded.sid) await updateAbsensiSessionToken(decoded.sid, accessToken);

    res.json({ success: true, data: { accessToken, server_time: wibStamp() } });
  } catch (err) {
    console.error('[ABSENSI] refresh error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/absensi/auth/logout
router.post('/logout', async (req, res) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (token) {
    revokeAbsensiToken(token);
    try {
      const jwt = (await import('jsonwebtoken')).default;
      const decoded = jwt.decode(token);
      if (decoded?.sid) {
        await absensiDb.prepare('DELETE FROM absensi_sessions WHERE session_id = ?').run(decoded.sid);
      }
    } catch { /* abaikan */ }
  }
  res.json({ success: true, message: 'Logout berhasil' });
});

// GET /api/absensi/auth/me
router.get('/me', authenticateAbsensi, async (req, res) => {
  try {
    const user = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(req.absensiUser.id);
    if (!user) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });
    res.json({ success: true, data: sanitizeAbsensiUser(user), server_time: wibStamp() });
  } catch (err) {
    console.error('[ABSENSI] me error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/absensi/auth/change-password — pengguna ganti password sendiri
router.post('/change-password', authenticateAbsensi, async (req, res) => {
  try {
    const oldPassword = String(req.body?.old_password || '');
    const newPassword = String(req.body?.new_password || '');

    if (!oldPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Password lama dan baru wajib diisi' });
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ success: false, message: 'Password baru minimal 6 karakter' });
    }

    const user = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(req.absensiUser.id);
    if (!user) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });

    const ok = await bcrypt.compare(oldPassword, user.password_hash);
    if (!ok) return res.status(401).json({ success: false, message: 'Password lama salah' });

    const hash = await bcrypt.hash(newPassword, 12);
    await absensiDb
      .prepare('UPDATE absensi_users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?')
      .run(hash, wibStamp().datetime, user.id);

    res.json({ success: true, message: 'Password berhasil diubah' });
  } catch (err) {
    console.error('[ABSENSI] change-password error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
