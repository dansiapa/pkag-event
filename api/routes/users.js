import express from 'express';
import bcrypt from 'bcryptjs';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { snapshotRawBody } from '../middleware/rawBody.js';
import { validators } from '../middleware/validators.js';
import { sanitizeUser } from '../utils/helpers.js';
import { countActiveSessions, revokeUserSessions } from '../utils/sessions.js';
import config from '../config.js';

const router = express.Router();

// Pakai body ASLI agar flag boolean (mis. multi_login) tidak dirusak sanitasi XSS
router.use(snapshotRawBody);
const raw = (req) => req.rawBody || req.body || {};

// GET /api/users - Admin: Get all users (termasuk jumlah sesi aktif)
router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const users = await db.prepare('SELECT * FROM users ORDER BY created_at DESC').all();
    const counts = await countActiveSessions();
    res.json({
      success: true,
      data: users.map(u => sanitizeUser({ ...u, active_sessions: counts[u.id] || 0 })),
    });
  } catch (err) {
    console.error('Users fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/users - Admin: Create user
router.post('/',
  authenticateToken,
  requireAdmin,
  sanitizeAll,
  validators.createUser,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { username, password, full_name, email, role, multi_login } = raw(req);
      
      const existing = await db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(username);
      if (existing) {
        return res.status(400).json({ success: false, message: 'Username exists' });
      }
      
      const passwordHash = await bcrypt.hash(password, config.password.saltRounds);
      
      const result = await db.prepare(`
        INSERT INTO users (username, password_hash, full_name, email, role, multi_login)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(username, passwordHash, full_name, email || null, role || 'officer', multi_login ? 1 : 0);
      
      res.status(201).json({
        success: true,
        message: 'User created',
        data: { id: result.lastInsertRowid }
      });
    } catch (err) {
      console.error('User create error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// PUT /api/users/:id - Admin: Update user
router.put('/:id',
  authenticateToken,
  requireAdmin,
  validators.idParam,
  handleValidationErrors,
  sanitizeAll,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { full_name, email, role, is_active, password, multi_login } = raw(req);
      
      const existing = await db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      
      const updates = [];
      const values = [];
      
      if (full_name) { updates.push('full_name = ?'); values.push(full_name); }
      if (email !== undefined) { updates.push('email = ?'); values.push(email); }
      if (role) { updates.push('role = ?'); values.push(role); }
      if (is_active !== undefined) { updates.push('is_active = ?'); values.push(is_active ? 1 : 0); }
      if (multi_login !== undefined) { updates.push('multi_login = ?'); values.push(multi_login ? 1 : 0); }
      if (password) {
        const hash = await bcrypt.hash(password, config.password.saltRounds);
        updates.push('password_hash = ?');
        values.push(hash);
      }
      
      if (updates.length === 0) {
        return res.status(400).json({ success: false, message: 'No fields to update' });
      }
      
      updates.push('updated_at = CURRENT_TIMESTAMP');
      values.push(id);
      
      await db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      
      res.json({ success: true, message: 'User updated' });
    } catch (err) {
      console.error('User update error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// DELETE /api/users/:id/sessions - Admin: keluarkan SEMUA sesi user (logout paksa)
router.delete('/:id/sessions',
  authenticateToken,
  requireAdmin,
  validators.idParam,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { id } = req.params;
      const user = await db.prepare('SELECT id, username FROM users WHERE id = ?').get(id);
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      
      const removed = await revokeUserSessions(id);
      res.json({
        success: true,
        message: `Semua sesi dikeluarkan (${removed} sesi)`,
        data: { removed },
      });
    } catch (err) {
      console.error('User sessions revoke error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// DELETE /api/users/:id - Admin: Delete user
router.delete('/:id',
  authenticateToken,
  requireAdmin,
  validators.idParam,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { id } = req.params;
      
      // Prevent self-delete
      if (parseInt(id) === req.user.id) {
        return res.status(400).json({ success: false, message: 'Cannot delete yourself' });
      }
      
      const result = await db.prepare('DELETE FROM users WHERE id = ?').run(id);
      if (result.changes === 0) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      
      res.json({ success: true, message: 'User deleted' });
    } catch (err) {
      console.error('User delete error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

export default router;
