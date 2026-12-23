import express from 'express';
import bcrypt from 'bcryptjs';
import db from '../database/db.js';
import { generateToken, generateRefreshToken, revokeToken, verifyRefreshToken } from '../middleware/auth.js';
import { createSession, isSessionActive, updateSessionToken, getSession } from '../utils/sessions.js';
import { validators } from '../middleware/validators.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { authLimiter, mfaLimiter } from '../middleware/rateLimiter.js';
import { sanitizeUser } from '../utils/helpers.js';
import config from '../config.js';
import { createMfaFlow, requiresMfa } from '../utils/mfa.js';

const router = express.Router();

/**
 * Terbitkan sesi + token login (dipakai login biasa dan setelah MFA lolos).
 * sid menautkan token ke sebuah sesi login, sehingga kebijakan multi_login
 * bisa ditegakkan.
 */
async function issueLogin(user, req) {
  const sessionId = await createSession(user, 'pending', req);
  const accessToken = generateToken(user, sessionId);
  const refreshToken = generateRefreshToken(user, sessionId);
  await updateSessionToken(sessionId, accessToken);
  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
    multi_login: Number(user.multi_login) ? 1 : 0
  };
}

const mfa = createMfaFlow({ db, table: 'users', scope: 'event', issueLogin });

// Max login attempts before lockout
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutes

// POST /api/auth/login
router.post('/login', 
  authLimiter,
  sanitizeAll,
  validators.login,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { username, password } = req.body;
      
      // Get user with prepared statement (SQL injection safe)
      const user = await db.prepare(
        'SELECT * FROM users WHERE username = ? COLLATE NOCASE'
      ).get(username);
      
      if (!user) {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials'
        });
      }
      
      // Check if account is locked (skip for admin)
      if (user.role !== 'admin' && user.locked_until && new Date(user.locked_until) > new Date()) {
        const remainingTime = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
        return res.status(423).json({
          success: false,
          message: `Account locked. Try again in ${remainingTime} minutes`
        });
      }
      
      // Check if user is active
      if (!user.is_active) {
        return res.status(403).json({
          success: false,
          message: 'Account is disabled'
        });
      }
      
      // Verify password (timing-safe comparison via bcrypt)
      const validPassword = await bcrypt.compare(password, user.password_hash);
      
      if (!validPassword) {
        // Increment login attempts (skip for admin)
        if (user.role !== 'admin') {
          const attempts = (user.login_attempts || 0) + 1;
          
          if (attempts >= MAX_LOGIN_ATTEMPTS) {
            // Lock account
            await db.prepare(
              'UPDATE users SET login_attempts = ?, locked_until = ? WHERE id = ?'
            ).run(attempts, new Date(Date.now() + LOCKOUT_DURATION).toISOString(), user.id);
            
            return res.status(423).json({
              success: false,
              message: 'Too many failed attempts. Account locked for 15 minutes'
            });
          }
          
          await db.prepare('UPDATE users SET login_attempts = ? WHERE id = ?').run(attempts, user.id);
        }
        
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials'
        });
      }
      
      // Reset login attempts on success
      await db.prepare(
        'UPDATE users SET login_attempts = 0, locked_until = NULL WHERE id = ?'
      ).run(user.id);
      
      // Admin wajib MFA: password benar baru langkah pertama.
      // Token akses diterbitkan setelah kode authenticator/email terverifikasi.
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
        message: 'Login successful',
        data: await issueLogin(user, req)
      });

    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }
);

// POST /api/auth/mfa/verify — langkah ke-2 login admin (kode authenticator / email)
router.post('/mfa/verify', mfaLimiter, mfa.verifyHandler);

// POST /api/auth/mfa/email — kirim kode cadangan ke email admin
router.post('/mfa/email', mfaLimiter, mfa.emailHandler);

// POST /api/auth/refresh
router.post('/refresh', sanitizeAll, async (req, res) => {
  try {
    const { refreshToken } = req.body;
    
    if (!refreshToken) {
      return res.status(400).json({
        success: false,
        message: 'Refresh token required'
      });
    }
    
    const decoded = verifyRefreshToken(refreshToken);
    if (!decoded) {
      return res.status(401).json({
        success: false,
        message: 'Invalid refresh token'
      });
    }
    
    // Sesi harus masih aktif (dibatalkan saat multi_login=0 & login baru)
    if (decoded.sid && !(await isSessionActive(decoded.sid))) {
      return res.status(401).json({
        success: false,
        message: 'Sesi sudah berakhir, silakan login kembali',
        code: 'SESSION_REVOKED'
      });
    }
    
    const user = await db.prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get(decoded.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User not found'
      });
    }
    
    const newAccessToken = generateToken(user, decoded.sid || null);
    // Rotasi: simpan token terbaru pada sesi
    if (decoded.sid) await updateSessionToken(decoded.sid, newAccessToken);
    
    res.json({
      success: true,
      data: { accessToken: newAccessToken }
    });
    
  } catch (err) {
    console.error('Refresh error:', err);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// POST /api/auth/logout
router.post('/logout', async (req, res) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (token) {
    revokeToken(token);
    // Hapus sesi login agar token tidak bisa dipakai lagi
    try {
      const jwt = (await import('jsonwebtoken')).default;
      const decoded = jwt.decode(token);
      if (decoded?.sid) {
        await db.prepare('DELETE FROM user_sessions WHERE session_id = ?').run(decoded.sid);
      }
    } catch { /* abaikan */ }
  }
  
  res.json({
    success: true,
    message: 'Logged out successfully'
  });
});

export default router;
