/**
 * Pengguna ABSENSI — /api/absensi/users/*
 * HANYA ADMIN. Admin dapat membuat akun admin, KOORDINATOR, dan anggota,
 * serta mengatur ulang password dan status aktifnya.
 */

import express from 'express';
import bcrypt from 'bcryptjs';
import absensiDb, { generatePassword } from '../../database/absensiDb.js';
import { authenticateAbsensi, requireAbsensiAdmin, sanitizeAbsensiUser, isAbsensiRole } from '../../middleware/absensiAuth.js';
import { wibStamp, wibPayload } from '../../utils/wib.js';

const router = express.Router();

const clean = (v, max = 120) => (v === null || v === undefined ? null : String(v).trim().slice(0, max) || null);

/** Cari username unik. */
async function uniqueUsername(base) {
  let candidate = base;
  for (let i = 1; i <= 50; i++) {
    const found = await absensiDb
      .prepare('SELECT id FROM absensi_users WHERE username = ? COLLATE NOCASE')
      .get(candidate);
    if (!found) return candidate;
    candidate = `${base}${i + 1}`;
  }
  return `${base}${Date.now().toString().slice(-4)}`;
}

// GET /api/absensi/users — daftar seluruh pengguna modul absensi
router.get('/', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const role = String(req.query.role || '').trim().toLowerCase();
    const search = String(req.query.search || '').trim();

    const where = [];
    const args = [];
    if (isAbsensiRole(role)) { where.push('role = ?'); args.push(role); }
    if (search) {
      where.push('(full_name LIKE ? OR username LIKE ? OR email LIKE ?)');
      const like = `%${search}%`;
      args.push(like, like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await absensiDb.prepare(`
      SELECT * FROM absensi_users ${whereSql} ORDER BY role ASC, full_name ASC
    `).all(...args);

    res.json({
      success: true,
      data: rows.map((r) => ({ ...sanitizeAbsensiUser(r), created_at_wib: wibPayload(r.created_at) })),
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] users list error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat pengguna' });
  }
});

/**
 * POST /api/absensi/users — buat akun baru (admin / anggota).
 * Admin dapat membuat akun anggota di sini.
 */
router.post('/', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const fullName = clean(req.body?.full_name, 100);
    const email = clean(req.body?.email, 150);
    const phone = clean(req.body?.phone, 30);
    const role = String(req.body?.role || '').trim().toLowerCase();
    const division = clean(req.body?.division, 100);
    const company = clean(req.body?.company, 150);
    const memberType = String(req.body?.member_type || '').trim().toLowerCase() || null;
    const multiLogin = req.body?.multi_login ? 1 : 0;

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ success: false, message: 'Nama lengkap wajib diisi' });
    }
    if (!isAbsensiRole(role)) {
      return res.status(400).json({ success: false, message: 'Peran tidak valid (admin / anggota)' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Format email tidak valid' });
    }
    if (email) {
      const dup = await absensiDb
        .prepare('SELECT id FROM absensi_users WHERE email = ? COLLATE NOCASE AND email IS NOT NULL')
        .get(email);
      if (dup) return res.status(400).json({ success: false, message: 'Email sudah terdaftar' });
    }
    if (role === 'anggota' && memberType && !['talent', 'panitia_talent', 'panitia'].includes(memberType)) {
      return res.status(400).json({ success: false, message: 'Jenis anggota harus Talent, Panitia & Talent, atau Panitia' });
    }

    let username = clean(req.body?.username, 50);
    if (username) {
      if (!/^[a-zA-Z0-9._]{3,50}$/.test(username)) {
        return res.status(400).json({ success: false, message: 'Username hanya huruf, angka, titik, underscore (3-50)' });
      }
      const dupUser = await absensiDb
        .prepare('SELECT id FROM absensi_users WHERE username = ? COLLATE NOCASE')
        .get(username);
      if (dupUser) return res.status(400).json({ success: false, message: `Username "${username}" sudah dipakai` });
    } else {
      const base = String(fullName).toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().replace(/\s+/g, '.').slice(0, 24) || 'pengguna';
      username = await uniqueUsername(base);
    }

    let password = String(req.body?.password || '');
    const auto = !password;
    if (auto) password = generatePassword(10);
    else if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password minimal 6 karakter' });
    }

    const hash = await bcrypt.hash(password, 12);
    const now = wibStamp();

    const result = await absensiDb.prepare(`
      INSERT INTO absensi_users
        (username, password_hash, full_name, email, phone, role, member_type, division, company,
         is_active, multi_login, must_change_password, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    `).run(
      username, hash, fullName, email, phone, role, memberType, division, company,
      multiLogin, auto ? 1 : 0, req.absensiUser.id, now.datetime, now.datetime,
    );

    const created = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      message: `Akun ${role} berhasil dibuat`,
      data: {
        ...sanitizeAbsensiUser(created),
        initial_password: auto ? password : undefined,
      },
    });
  } catch (err) {
    console.error('[ABSENSI] user create error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat akun' });
  }
});

/**
 * PUT /api/absensi/users/:id — ubah data & peran pengguna.
 * Proteksi: admin tidak bisa menurunkan peran / menonaktifkan dirinya sendiri.
 */
router.put('/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });

    const fullName = clean(req.body?.full_name, 100) || existing.full_name;
    const email = clean(req.body?.email, 150);
    const phone = clean(req.body?.phone, 30);
    const role = String(req.body?.role || existing.role).trim().toLowerCase();
    const division = clean(req.body?.division, 100);
    const company = clean(req.body?.company, 150);
    const isActive = req.body?.is_active === undefined ? Number(existing.is_active) : (req.body.is_active ? 1 : 0);
    const multiLogin = req.body?.multi_login === undefined ? Number(existing.multi_login) : (req.body.multi_login ? 1 : 0);

    if (!isAbsensiRole(role)) {
      return res.status(400).json({ success: false, message: 'Peran tidak valid' });
    }
    // Cegah admin mengunci dirinya sendiri dari sistem
    if (id === req.absensiUser.id) {
      if (role !== 'admin') {
        return res.status(400).json({ success: false, message: 'Anda tidak dapat menurunkan peran akun sendiri' });
      }
      if (!isActive) {
        return res.status(400).json({ success: false, message: 'Anda tidak dapat menonaktifkan akun sendiri' });
      }
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Format email tidak valid' });
    }
    if (email && email.toLowerCase() !== String(existing.email || '').toLowerCase()) {
      const dup = await absensiDb
        .prepare('SELECT id FROM absensi_users WHERE email = ? COLLATE NOCASE AND id <> ?')
        .get(email, id);
      if (dup) return res.status(400).json({ success: false, message: 'Email sudah dipakai pengguna lain' });
    }

    await absensiDb.prepare(`
      UPDATE absensi_users
      SET full_name = ?, email = ?, phone = ?, role = ?, division = ?, company = ?,
          is_active = ?, multi_login = ?, updated_at = ?
      WHERE id = ?
    `).run(fullName, email, phone, role, division, company, isActive, multiLogin, wibStamp().datetime, id);

    // Cabut sesi bila multi-login dimatikan atau akun dinonaktifkan
    if (!multiLogin || !isActive) {
      await absensiDb.prepare('DELETE FROM absensi_sessions WHERE user_id = ?').run(id);
    }

    const updated = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    res.json({ success: true, message: 'Data pengguna diperbarui', data: sanitizeAbsensiUser(updated) });
  } catch (err) {
    console.error('[ABSENSI] user update error:', err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui pengguna' });
  }
});

// POST /api/absensi/users/:id/reset-password — admin reset password pengguna
router.post('/:id/reset-password', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });

    // Terima `new_password` (utama) maupun `password` (alias lama dari frontend).
    let newPassword = String(req.body?.new_password ?? req.body?.password ?? '').trim();
    const auto = !newPassword;
    if (auto) newPassword = generatePassword(10);
    else if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Password minimal 6 karakter' });
    }

    const hash = await bcrypt.hash(newPassword, 12);
    await absensiDb.prepare(`
      UPDATE absensi_users
      SET password_hash = ?, must_change_password = ?, login_attempts = 0, locked_until = NULL, updated_at = ?
      WHERE id = ?
    `).run(hash, auto ? 1 : 0, wibStamp().datetime, id);

    await absensiDb.prepare('DELETE FROM absensi_sessions WHERE user_id = ?').run(id);

    res.json({
      success: true,
      message: auto ? 'Password baru dibuat otomatis' : 'Password berhasil direset',
      data: { username: existing.username, new_password: newPassword },
    });
  } catch (err) {
    console.error('[ABSENSI] user reset-password error:', err);
    res.status(500).json({ success: false, message: 'Gagal reset password' });
  }
});

// POST /api/absensi/users/:id/toggle — aktif/nonaktifkan akun
router.post('/:id/toggle', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (id === req.absensiUser.id) {
      return res.status(400).json({ success: false, message: 'Anda tidak dapat menonaktifkan akun sendiri' });
    }
    const existing = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });

    const next = Number(existing.is_active) ? 0 : 1;
    await absensiDb
      .prepare('UPDATE absensi_users SET is_active = ?, updated_at = ? WHERE id = ?')
      .run(next, wibStamp().datetime, id);
    if (!next) await absensiDb.prepare('DELETE FROM absensi_sessions WHERE user_id = ?').run(id);

    res.json({
      success: true,
      message: next ? 'Akun diaktifkan' : 'Akun dinonaktifkan',
      data: { id, is_active: next },
    });
  } catch (err) {
    console.error('[ABSENSI] user toggle error:', err);
    res.status(500).json({ success: false, message: 'Gagal mengubah status akun' });
  }
});

// DELETE /api/absensi/users/:id — hapus akun (bukan akun sendiri)
router.delete('/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (id === req.absensiUser.id) {
      return res.status(400).json({ success: false, message: 'Anda tidak dapat menghapus akun sendiri' });
    }
    const existing = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });

    await absensiDb.batch([
      { sql: 'DELETE FROM absensi_records WHERE user_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_scan_logs WHERE user_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_logs WHERE user_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_sessions WHERE user_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_users WHERE id = ?', args: [id] },
    ]);

    res.json({ success: true, message: 'Pengguna dihapus' });
  } catch (err) {
    console.error('[ABSENSI] user delete error:', err);
    res.status(500).json({ success: false, message: 'Gagal menghapus pengguna' });
  }
});

export default router;
