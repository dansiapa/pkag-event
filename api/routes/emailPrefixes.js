import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { sanitizeAll } from '../middleware/validator.js';
import { decodeHtml } from '../utils/entities.js';
import { toBool } from '../utils/coerce.js';

const router = express.Router();

// Batas aman: cegah input raksasa dikirim sebagai query string.
const MAX_PREFIX_LEN = 190;

/**
 * Normalisasi satu prefix email: buang '@' di depan, spasi, dan huruf besar.
 * Disimpan TANPA '@' supaya pencocokan konsisten (lihat `emailMatchesPrefix`).
 */
export const normalizePrefix = (value) =>
  String(value ?? '')
    .trim()
    .replace(/^@+/, '')
    .replace(/\s+/g, '')
    .toLowerCase();

/**
 * Cek apakah alamat email cocok dengan salah satu prefix yang diizinkan.
 * - Domain email dibandingkan case-insensitive.
 * - `www.` diabaikan di kedua sisi supaya `x@www.astra.ac.id` tetap lolos.
 * - Cocok PERSIS (bukan subdomain) agar `astra.ac.id` tidak otomatis
 *   menerima `nama.ac.astra.ac.id`.
 */
export function emailMatchesPrefix(email, prefixes) {
  const at = String(email ?? '').lastIndexOf('@');
  if (at < 0) return false;
  const domain = normalizePrefix(String(email).slice(at + 1));
  if (!domain) return false;

  return (prefixes || []).some((raw) => {
    const p = normalizePrefix(raw);
    if (!p) return false;
    return domain === p || domain === `www.${p}`;
  });
}

// GET /api/email-prefixes - Public: daftar prefix AKTIF saja.
// Dipakai halaman pendaftaran agar peserta tahu domain yang diizinkan.
router.get('/', async (req, res) => {
  try {
    const rows = await db.prepare(`
      SELECT prefix, label FROM email_prefixes WHERE is_active = 1 ORDER BY prefix ASC
    `).all();
    res.json({
      success: true,
      data: rows.map(r => ({ prefix: decodeHtml(r.prefix), label: decodeHtml(r.label) })),
    });
  } catch (err) {
    console.error('Email prefixes fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/email-prefixes/admin/all - Admin: semua prefix (aktif & nonaktif)
router.get('/admin/all', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const rows = await db.prepare('SELECT * FROM email_prefixes ORDER BY prefix ASC').all();
    res.json({
      success: true,
      data: rows.map(r => ({ ...r, prefix: decodeHtml(r.prefix), label: decodeHtml(r.label) })),
    });
  } catch (err) {
    console.error('Email prefixes admin error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/email-prefixes - Admin: tambah prefix
router.post('/', authenticateToken, requireAdmin, sanitizeAll, async (req, res) => {
  try {
    const prefix = normalizePrefix(req.body?.prefix);
    const label = String(req.body?.label ?? '').trim() || null;

    if (!prefix) return res.status(400).json({ success: false, message: 'Prefix email wajib diisi' });
    if (prefix.length > MAX_PREFIX_LEN) {
      return res.status(400).json({ success: false, message: 'Prefix email terlalu panjang' });
    }
    // Cegah input yang bukan domain biasa (mis. karakter aneh di tengah).
    if (!/^[a-z0-9.-]+$/.test(prefix)) {
      return res.status(400).json({ success: false, message: 'Format prefix email tidak valid' });
    }

    const dup = await db.prepare('SELECT id FROM email_prefixes WHERE prefix = ? COLLATE NOCASE').get(prefix);
    if (dup) return res.status(400).json({ success: false, message: 'Prefix email ini sudah ada' });

    const isActive = toBool(req.body?.is_active, 1);
    const result = await db.prepare(
      'INSERT INTO email_prefixes (prefix, label, is_active) VALUES (?, ?, ?)'
    ).run(prefix, label, isActive);

    res.status(201).json({
      success: true,
      message: 'Prefix email ditambahkan',
      data: { id: result.lastInsertRowid, prefix },
    });
  } catch (err) {
    console.error('Email prefix create error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// PUT /api/email-prefixes/:id - Admin: ubah prefix / label / status aktif
router.put('/:id', authenticateToken, requireAdmin, sanitizeAll, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await db.prepare('SELECT * FROM email_prefixes WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Prefix email tidak ditemukan' });

    const prefix = req.body?.prefix !== undefined ? normalizePrefix(req.body.prefix) : existing.prefix;
    const label = req.body?.label !== undefined
      ? (String(req.body.label).trim() || null)
      : existing.label;

    if (!prefix) return res.status(400).json({ success: false, message: 'Prefix email wajib diisi' });
    if (prefix.length > MAX_PREFIX_LEN) {
      return res.status(400).json({ success: false, message: 'Prefix email terlalu panjang' });
    }
    if (!/^[a-z0-9.-]+$/.test(prefix)) {
      return res.status(400).json({ success: false, message: 'Format prefix email tidak valid' });
    }

    const dup = await db.prepare(
      'SELECT id FROM email_prefixes WHERE prefix = ? COLLATE NOCASE AND id <> ?'
    ).get(prefix, id);
    if (dup) return res.status(400).json({ success: false, message: 'Prefix email ini sudah ada' });

    const isActive = req.body?.is_active !== undefined
      ? toBool(req.body.is_active, existing.is_active)
      : existing.is_active;

    await db.prepare('UPDATE email_prefixes SET prefix = ?, label = ?, is_active = ? WHERE id = ?')
      .run(prefix, label, isActive, id);

    res.json({ success: true, message: 'Prefix email diperbarui' });
  } catch (err) {
    console.error('Email prefix update error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// DELETE /api/email-prefixes/:id - Admin: hapus prefix
router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await db.prepare('SELECT id FROM email_prefixes WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Prefix email tidak ditemukan' });

    await db.prepare('DELETE FROM email_prefixes WHERE id = ?').run(id);
    res.json({ success: true, message: 'Prefix email dihapus' });
  } catch (err) {
    console.error('Email prefix delete error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;