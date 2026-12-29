import express from 'express';
import multer from 'multer';
import { randomUUID } from 'crypto';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';

/**
 * Tampilan website yang dapat diatur admin (font, warna, latar, menu,
 * urutan/visibilitas section, isi halaman publik).
 *
 *   GET    /api/site/config          publik   → konfigurasi tersimpan (atau null)
 *   PUT    /api/site/config          admin    → simpan konfigurasi
 *   GET    /api/site/assets          admin    → daftar aset (tanpa isi)
 *   POST   /api/site/assets          admin    → unggah font/gambar (multipart "file", field "kind")
 *   GET    /api/site/assets/:id      publik   → isi aset (cache lama, immutable)
 *   DELETE /api/site/assets/:id      admin
 *
 * Konfigurasi disimpan sebagai JSON di tabel settings (key "site_config").
 * Aset disimpan base64 di tabel site_assets agar tidak bergantung pada
 * penyimpanan file (berjalan sama di Vercel/Turso maupun AWS/Postgres).
 */

const router = express.Router();

const CONFIG_KEY = 'site_config';
const MAX_CONFIG_BYTES = 256 * 1024;
const MAX_DEPTH = 10;
const MAX_STRING = 10000;

const LIMITS = {
  font: 1.5 * 1024 * 1024,
  image: 2 * 1024 * 1024,
};

// Deteksi tipe berdasarkan isi file (magic bytes), bukan nama/MIME dari klien.
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  const head4 = buf.subarray(0, 4).toString('latin1');
  if (head4 === 'wOF2') return { kind: 'font', mime: 'font/woff2', ext: 'woff2' };
  if (head4 === 'wOFF') return { kind: 'font', mime: 'font/woff', ext: 'woff' };
  if (head4 === 'OTTO') return { kind: 'font', mime: 'font/otf', ext: 'otf' };
  if (buf.readUInt32BE(0) === 0x00010000 || head4 === 'true') return { kind: 'font', mime: 'font/ttf', ext: 'ttf' };
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString('latin1') === 'PNG') return { kind: 'image', mime: 'image/png', ext: 'png' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  if (head4 === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  if (buf.subarray(0, 6).toString('latin1') === 'GIF89a' || buf.subarray(0, 6).toString('latin1') === 'GIF87a') return { kind: 'image', mime: 'image/gif', ext: 'gif' };
  return null;
}

const assetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(LIMITS.font, LIMITS.image), files: 1, fields: 3, fieldSize: 1024 },
});

function handleAssetUpload(req, res, next) {
  assetUpload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, message: 'File terlalu besar (maks. 2 MB untuk gambar, 1,5 MB untuk font).' });
    }
    return res.status(400).json({ success: false, message: 'Upload tidak valid' });
  });
}

// Tolak skema URL berbahaya di mana pun di dalam konfigurasi, lalu batasi
// kedalaman/panjang agar konfigurasi tidak bisa dipakai untuk membebani server.
function validateConfig(value, depth = 0) {
  if (depth > MAX_DEPTH) return 'Struktur konfigurasi terlalu dalam';
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return null;
  if (typeof value === 'string') {
    if (value.length > MAX_STRING) return 'Ada teks yang terlalu panjang';
    if (/^\s*(javascript|vbscript|data:text\/html)\s*:?/i.test(value)) return 'URL tidak diizinkan';
    return null;
  }
  if (Array.isArray(value)) {
    if (value.length > 200) return 'Daftar terlalu panjang';
    for (const v of value) { const e = validateConfig(v, depth + 1); if (e) return e; }
    return null;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return 'Kunci tidak valid';
      const e = validateConfig(v, depth + 1); if (e) return e;
    }
    return null;
  }
  return 'Tipe nilai tidak didukung';
}

router.get('/config', async (req, res) => {
  try {
    const row = await db.prepare('SELECT value_id, updated_at FROM settings WHERE key = ?').get(CONFIG_KEY);
    let config = null;
    if (row?.value_id) {
      try { config = JSON.parse(row.value_id); } catch { config = null; }
    }
    res.set('Cache-Control', 'no-cache');
    res.json({ success: true, data: { config, updated_at: row?.updated_at || null } });
  } catch (err) {
    console.error('Site config fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

router.put('/config', authenticateToken, requireAdmin, async (req, res) => {
  try {
    // Pakai body asli (sebelum sanitasi XSS global) agar teks seperti
    // "Help & Support" atau "<3" tidak berubah; nilai hanya dirender
    // sebagai teks oleh React, dan URL divalidasi di bawah serta saat render.
    const body = req.rawBody && typeof req.rawBody === 'object' ? req.rawBody : req.body;
    const config = body?.config;
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      return res.status(400).json({ success: false, message: 'Konfigurasi tidak valid' });
    }
    const error = validateConfig(config);
    if (error) return res.status(400).json({ success: false, message: error });
    const json = JSON.stringify(config);
    if (Buffer.byteLength(json) > MAX_CONFIG_BYTES) {
      return res.status(400).json({ success: false, message: 'Konfigurasi terlalu besar' });
    }
    await db.prepare(`
      INSERT INTO settings (key, value_id, value_en, updated_at)
      VALUES (?, ?, NULL, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value_id = excluded.value_id, updated_at = CURRENT_TIMESTAMP
    `).run(CONFIG_KEY, json);
    res.json({ success: true, message: 'Tampilan website disimpan' });
  } catch (err) {
    console.error('Site config save error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

router.get('/assets', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const rows = await db.prepare(
      'SELECT id, kind, filename, mime, size, created_at FROM site_assets ORDER BY created_at DESC'
    ).all();
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('Site assets list error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

router.post('/assets', authenticateToken, requireAdmin, uploadLimiter, handleAssetUpload, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'File wajib diunggah' });
    const type = sniff(req.file.buffer);
    if (!type) {
      return res.status(400).json({ success: false, message: 'Format tidak didukung. Font: WOFF2/WOFF/TTF/OTF. Gambar: PNG/JPG/WEBP/GIF.' });
    }
    const wanted = String(req.body?.kind || '').trim();
    if (wanted && wanted !== type.kind) {
      return res.status(400).json({ success: false, message: wanted === 'font' ? 'File bukan font' : 'File bukan gambar' });
    }
    if (req.file.size > LIMITS[type.kind]) {
      return res.status(400).json({ success: false, message: type.kind === 'font' ? 'Font maks. 1,5 MB' : 'Gambar maks. 2 MB' });
    }
    const id = randomUUID();
    const filename = String(req.file.originalname || `${type.kind}.${type.ext}`)
      .replace(/[^\w.\- ]+/g, '_').slice(0, 120);
    await db.prepare(
      'INSERT INTO site_assets (id, kind, filename, mime, size, data) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, type.kind, filename, type.mime, req.file.size, req.file.buffer.toString('base64'));
    res.status(201).json({ success: true, data: { id, kind: type.kind, filename, mime: type.mime, size: req.file.size } });
  } catch (err) {
    console.error('Site asset upload error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

router.get('/assets/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).end();
    const row = await db.prepare('SELECT mime, data FROM site_assets WHERE id = ?').get(id);
    if (!row) return res.status(404).end();
    res.set('Content-Type', row.mime);
    res.set('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.set('Access-Control-Allow-Origin', '*');
    res.send(Buffer.from(row.data, 'base64'));
  } catch (err) {
    console.error('Site asset fetch error:', err);
    res.status(500).end();
  }
});

router.delete('/assets/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await db.prepare('DELETE FROM site_assets WHERE id = ?').run(String(req.params.id || ''));
    if (!result.changes) return res.status(404).json({ success: false, message: 'Aset tidak ditemukan' });
    res.json({ success: true, message: 'Aset dihapus' });
  } catch (err) {
    console.error('Site asset delete error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
