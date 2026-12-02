/**
 * Anggota modul ABSENSI — /api/absensi/members/*
 * Admin & koordinator mendaftarkan anggota (talent/panitia) beserta akun login.
 */

import express from 'express';
import bcrypt from 'bcryptjs';
import absensiDb, { generateUsername, generatePassword } from '../../database/absensiDb.js';
import { authenticateAbsensi, requireAbsensiAdmin, sanitizeAbsensiUser } from '../../middleware/absensiAuth.js';
import { wibStamp } from '../../utils/wib.js';

const router = express.Router();

const MAX_LIMIT = 200;
// Jenis anggota: Talent, Panitia & Talent, Panitia
const MEMBER_TYPES = ['talent', 'panitia_talent', 'panitia'];

const clean = (v, max = 120) => (v === null || v === undefined ? null : String(v).trim().slice(0, max) || null);

/** Cari username unik (tambahkan angka bila sudah dipakai). */
async function uniqueUsername(base) {
  let candidate = base;
  let i = 1;
  // Batasi 50 percobaan agar tidak menggantung
  while (i <= 50) {
    const found = await absensiDb
      .prepare('SELECT id FROM absensi_users WHERE username = ? COLLATE NOCASE')
      .get(candidate);
    if (!found) return candidate;
    i += 1;
    candidate = `${base}${i}`;
  }
  return `${base}${Date.now().toString().slice(-4)}`;
}

// GET /api/absensi/members — daftar anggota (dengan pencarian & filter)
router.get('/', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const type = String(req.query.type || '').trim().toLowerCase();
    const division = String(req.query.division || '').trim();
    const status = String(req.query.status || '').trim().toLowerCase();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    const where = ["role = 'anggota'"];
    const args = [];

    if (search) {
      where.push('(full_name LIKE ? OR username LIKE ? OR email LIKE ? OR phone LIKE ? OR company LIKE ? OR division LIKE ?)');
      const like = `%${search}%`;
      args.push(like, like, like, like, like, like);
    }
    if (MEMBER_TYPES.includes(type)) {
      where.push('member_type = ?');
      args.push(type);
    }
    if (division) {
      where.push('division = ?');
      args.push(division);
    }
    if (status === 'active') where.push('is_active = 1');
    if (status === 'inactive') where.push('is_active = 0');

    const whereSql = `WHERE ${where.join(' AND ')}`;

    const totalRow = await absensiDb
      .prepare(`SELECT COUNT(*) AS n FROM absensi_users ${whereSql}`)
      .get(...args);
    const total = Number(totalRow?.n || 0);

    const rows = await absensiDb.prepare(`
      SELECT * FROM absensi_users ${whereSql}
      ORDER BY full_name ASC
      LIMIT ? OFFSET ?
    `).all(...args, limit, offset);

    // Jumlah titik yang sudah diikuti tiap anggota (untuk kolom ringkas)
    const ids = rows.map((r) => r.id);
    let counts = {};
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(',');
      const countRows = await absensiDb.prepare(`
        SELECT user_id, COUNT(*) AS n FROM absensi_records
        WHERE user_id IN (${placeholders})
        GROUP BY user_id
      `).all(...ids);
      counts = Object.fromEntries(countRows.map((r) => [r.user_id, Number(r.n)]));
    }

    res.json({
      success: true,
      data: rows.map((r) => ({ ...sanitizeAbsensiUser(r), attended_points: counts[r.id] || 0 })),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    console.error('[ABSENSI] members list error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat data anggota' });
  }
});

// GET /api/absensi/members/divisions — daftar divisi unik (untuk filter)
router.get('/divisions', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const rows = await absensiDb.prepare(`
      SELECT DISTINCT division FROM absensi_users
      WHERE role = 'anggota' AND division IS NOT NULL AND division <> ''
      ORDER BY division ASC
    `).all();
    res.json({ success: true, data: rows.map((r) => r.division) });
  } catch (err) {
    console.error('[ABSENSI] divisions error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat divisi' });
  }
});

/**
 * POST /api/absensi/members — daftarkan anggota baru + buatkan akun login.
 * Field: full_name, email, phone, member_type, division, company, username?, password?
 */
router.post('/', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const fullName = clean(req.body?.full_name, 100);
    const email = clean(req.body?.email, 150);
    const phone = clean(req.body?.phone, 30);
    const memberType = String(req.body?.member_type || '').trim().toLowerCase();
    const division = clean(req.body?.division, 100);
    const company = clean(req.body?.company, 150);

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ success: false, message: 'Nama lengkap wajib diisi (min. 2 karakter)' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Format email tidak valid' });
    }
    if (!MEMBER_TYPES.includes(memberType)) {
      return res.status(400).json({ success: false, message: 'Jenis anggota wajib dipilih: Talent atau Panitia' });
    }
    if (email) {
      const dup = await absensiDb
        .prepare('SELECT id FROM absensi_users WHERE email = ? COLLATE NOCASE AND email IS NOT NULL')
        .get(email);
      if (dup) return res.status(400).json({ success: false, message: 'Email sudah terdaftar' });
    }

    let username = clean(req.body?.username, 50);
    let plainPassword = String(req.body?.password || '');
    let generated = false;

    if (username) {
      if (!/^[a-zA-Z0-9._]{3,50}$/.test(username)) {
        return res.status(400).json({ success: false, message: 'Username hanya huruf, angka, titik, underscore (3-50)' });
      }
      const dupUser = await absensiDb
        .prepare('SELECT id FROM absensi_users WHERE username = ? COLLATE NOCASE')
        .get(username);
      if (dupUser) return res.status(400).json({ success: false, message: `Username "${username}" sudah dipakai` });
    } else {
      username = await uniqueUsername(generateUsername(fullName));
    }

    if (!plainPassword) {
      plainPassword = generatePassword(8);
      generated = true;
    } else if (plainPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Password minimal 6 karakter' });
    }

    const hash = await bcrypt.hash(plainPassword, 12);
    const now = wibStamp();

    const result = await absensiDb.prepare(`
      INSERT INTO absensi_users
        (username, password_hash, full_name, email, phone, role, member_type, division, company,
         is_active, multi_login, must_change_password, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'anggota', ?, ?, ?, 1, 0, ?, ?, ?, ?)
    `).run(
      username, hash, fullName, email, phone, memberType, division, company,
      generated ? 1 : 0, req.absensiUser.id, now.datetime, now.datetime,
    );

    const created = await absensiDb
      .prepare('SELECT * FROM absensi_users WHERE id = ?')
      .get(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      message: 'Anggota berhasil didaftarkan',
      data: {
        ...sanitizeAbsensiUser(created),
        initial_password: generated ? plainPassword : undefined,
        notes: generated ? 'Password dibuat otomatis — sampaikan ke anggota' : undefined,
      },
    });
  } catch (err) {
    console.error('[ABSENSI] member create error:', err);
    res.status(500).json({ success: false, message: 'Gagal mendaftarkan anggota' });
  }
});

// PUT /api/absensi/members/:id — ubah data anggota
router.put('/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, message: 'ID tidak valid' });

    const existing = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Anggota tidak ditemukan' });
    if (existing.role !== 'anggota') {
      return res.status(400).json({ success: false, message: 'Gunakan menu Pengguna untuk akun admin/koordinator' });
    }

    const fullName = clean(req.body?.full_name, 100) || existing.full_name;
    const email = clean(req.body?.email, 150);
    const phone = clean(req.body?.phone, 30);
    const memberType = String(req.body?.member_type || existing.member_type || '').trim().toLowerCase();
    const division = clean(req.body?.division, 100);
    const company = clean(req.body?.company, 150);
    const isActive = req.body?.is_active === undefined ? Number(existing.is_active) : (req.body.is_active ? 1 : 0);

    if (!MEMBER_TYPES.includes(memberType)) {
      return res.status(400).json({ success: false, message: 'Jenis anggota harus Talent atau Panitia' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Format email tidak valid' });
    }
    if (email && email.toLowerCase() !== String(existing.email || '').toLowerCase()) {
      const dup = await absensiDb
        .prepare('SELECT id FROM absensi_users WHERE email = ? COLLATE NOCASE AND id <> ?')
        .get(email, id);
      if (dup) return res.status(400).json({ success: false, message: 'Email sudah dipakai anggota lain' });
    }

    await absensiDb.prepare(`
      UPDATE absensi_users
      SET full_name = ?, email = ?, phone = ?, member_type = ?, division = ?, company = ?,
          is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(fullName, email, phone, memberType, division, company, isActive, wibStamp().datetime, id);

    const updated = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    res.json({ success: true, message: 'Data anggota diperbarui', data: sanitizeAbsensiUser(updated) });
  } catch (err) {
    console.error('[ABSENSI] member update error:', err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui anggota' });
  }
});

// POST /api/absensi/members/:id/reset-password
router.post('/:id/reset-password', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Anggota tidak ditemukan' });

    // Terima `new_password` (utama) maupun `password` (alias).
    let newPassword = String(req.body?.new_password ?? req.body?.password ?? '').trim();
    const auto = !newPassword;
    if (auto) newPassword = generatePassword(8);
    else if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Password minimal 6 karakter' });
    }

    const hash = await bcrypt.hash(newPassword, 12);
    await absensiDb.prepare(`
      UPDATE absensi_users
      SET password_hash = ?, must_change_password = ?, login_attempts = 0, locked_until = NULL, updated_at = ?
      WHERE id = ?
    `).run(hash, auto ? 1 : 0, wibStamp().datetime, id);

    // Cabut sesi lama agar perangkat lama tidak tetap masuk
    await absensiDb.prepare('DELETE FROM absensi_sessions WHERE user_id = ?').run(id);

    res.json({
      success: true,
      message: auto ? 'Password baru dibuat otomatis' : 'Password berhasil direset',
      data: { username: existing.username, new_password: newPassword },
    });
  } catch (err) {
    console.error('[ABSENSI] reset-password error:', err);
    res.status(500).json({ success: false, message: 'Gagal reset password' });
  }
});

// DELETE /api/absensi/members/:id — hapus anggota beserta record absensinya
router.delete('/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Anggota tidak ditemukan' });
    if (existing.role !== 'anggota') {
      return res.status(400).json({ success: false, message: 'Akun admin/koordinator tidak bisa dihapus dari sini' });
    }

    await absensiDb.batch([
      { sql: 'DELETE FROM absensi_records WHERE user_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_scan_logs WHERE user_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_logs WHERE user_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_sessions WHERE user_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_users WHERE id = ?', args: [id] },
    ]);

    res.json({ success: true, message: 'Anggota dihapus' });
  } catch (err) {
    console.error('[ABSENSI] member delete error:', err);
    res.status(500).json({ success: false, message: 'Gagal menghapus anggota' });
  }
});

export default router;
