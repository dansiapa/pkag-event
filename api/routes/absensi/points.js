/**
 * Titik ABSENSI — /api/absensi/points/*
 * Setiap titik punya barcode lokasi sendiri yang dicetak & ditempel di lokasi.
 * Anggota scan barcode tersebut untuk mencatat kehadiran.
 */

import express from 'express';
import absensiDb, { generatePointCode } from '../../database/absensiDb.js';
import { authenticateAbsensi, requireAbsensiKoordinator, requireAbsensiAdmin } from '../../middleware/absensiAuth.js';
import { wibStamp, wibPayload } from '../../utils/wib.js';
import { generateQRDataURL } from '../../utils/qr.js';

const router = express.Router();

const POINT_TYPES = ['checkin', 'checkout', 'session', 'general'];
const SCAN_MODES = ['single', 'multi'];

const clean = (v, max = 150) => (v === null || v === undefined ? null : String(v).trim().slice(0, max) || null);

/** Tambahkan info WIB siap tampil pada satu baris titik. */
function decoratePoint(row) {
  if (!row) return row;
  return {
    ...row,
    is_active: Number(row.is_active) ? 1 : 0,
    created_at_wib: wibPayload(row.created_at),
    valid_from_wib: row.valid_from ? wibPayload(row.valid_from) : null,
    valid_until_wib: row.valid_until ? wibPayload(row.valid_until) : null,
  };
}

// GET /api/absensi/points — daftar titik absensi + jumlah hadir
router.get('/', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const rows = await absensiDb.prepare(`
      SELECT p.*,
             (SELECT COUNT(*) FROM absensi_records r WHERE r.point_id = p.id) AS attended_count
      FROM absensi_points p
      ORDER BY p.display_order ASC, p.id ASC
    `).all();

    const totalMembers = await absensiDb
      .prepare("SELECT COUNT(*) AS n FROM absensi_users WHERE role = 'anggota' AND is_active = 1")
      .get();

    res.json({
      success: true,
      data: rows.map((r) => ({
        ...decoratePoint(r),
        attended_count: Number(r.attended_count || 0),
        total_members: Number(totalMembers?.n || 0),
      })),
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] points list error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat titik absensi' });
  }
});

// GET /api/absensi/points/:id — detail satu titik
router.get('/:id', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const row = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ success: false, message: 'Titik absensi tidak ditemukan' });
    res.json({ success: true, data: decoratePoint(row) });
  } catch (err) {
    console.error('[ABSENSI] point detail error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat titik absensi' });
  }
});

// GET /api/absensi/points/:id/qr — barcode lokasi (PNG data URL) untuk dicetak
router.get('/:id/qr', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const row = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ success: false, message: 'Titik absensi tidak ditemukan' });

    const dataUrl = await generateQRDataURL(row.code);
    res.json({
      success: true,
      data: {
        point: decoratePoint(row),
        code: row.code,
        qr_image: dataUrl,
        hint: 'Cetak & tempel barcode ini di lokasi absensi',
      },
    });
  } catch (err) {
    console.error('[ABSENSI] point qr error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat barcode' });
  }
});

/**
 * POST /api/absensi/points — bentuk titik absensi baru (barcode lokasi dibuat otomatis)
 */
router.post('/', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const name = clean(req.body?.name, 120);
    const description = clean(req.body?.description, 500);
    const location = clean(req.body?.location, 150);
    const pointType = String(req.body?.point_type || 'checkin').trim().toLowerCase();
    const scanMode = String(req.body?.scan_mode || 'single').trim().toLowerCase();
    const displayOrder = parseInt(req.body?.display_order, 10) || 0;

    if (!name) {
      return res.status(400).json({ success: false, message: 'Nama titik absensi wajib diisi' });
    }
    if (!POINT_TYPES.includes(pointType)) {
      return res.status(400).json({ success: false, message: 'Jenis titik tidak valid' });
    }
    if (!SCAN_MODES.includes(scanMode)) {
      return res.status(400).json({ success: false, message: 'Mode scan tidak valid' });
    }

    // Pastikan kode unik
    let code = generatePointCode();
    for (let i = 0; i < 20; i++) {
      const dup = await absensiDb.prepare('SELECT id FROM absensi_points WHERE code = ?').get(code);
      if (!dup) break;
      code = generatePointCode();
    }

    const now = wibStamp();
    const result = await absensiDb.prepare(`
      INSERT INTO absensi_points
        (code, name, description, location, point_type, scan_mode, is_active, display_order, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(code, name, description, location, pointType, scanMode, displayOrder, req.absensiUser.id, now.datetime, now.datetime);

    const created = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({
      success: true,
      message: `Titik "${name}" berhasil dibuat`,
      data: decoratePoint(created),
    });
  } catch (err) {
    console.error('[ABSENSI] point create error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat titik absensi' });
  }
});

/**
 * PUT /api/absensi/points/:id — ubah titik (nama, lokasi, jenis, mode, status).
 * `code` sengaja TIDAK diubah di sini karena barcode mungkin sudah dicetak;
 * gunakan endpoint regenerate-code untuk menggantinya.
 */
router.put('/:id', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Titik absensi tidak ditemukan' });

    const name = clean(req.body?.name, 120) || existing.name;
    const description = clean(req.body?.description, 500);
    const location = clean(req.body?.location, 150);
    const pointType = String(req.body?.point_type || existing.point_type || 'checkin').trim().toLowerCase();
    const scanMode = String(req.body?.scan_mode || existing.scan_mode || 'single').trim().toLowerCase();
    const displayOrder = req.body?.display_order === undefined
      ? Number(existing.display_order || 0)
      : (parseInt(req.body.display_order, 10) || 0);
    const isActive = req.body?.is_active === undefined ? Number(existing.is_active) : (req.body.is_active ? 1 : 0);

    if (!POINT_TYPES.includes(pointType)) {
      return res.status(400).json({ success: false, message: 'Jenis titik tidak valid' });
    }
    if (!SCAN_MODES.includes(scanMode)) {
      return res.status(400).json({ success: false, message: 'Mode scan tidak valid' });
    }

    await absensiDb.prepare(`
      UPDATE absensi_points
      SET name = ?, description = ?, location = ?, point_type = ?, scan_mode = ?,
          display_order = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(name, description, location, pointType, scanMode, displayOrder, isActive, wibStamp().datetime, id);

    const updated = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(id);
    res.json({ success: true, message: 'Titik absensi diperbarui', data: decoratePoint(updated) });
  } catch (err) {
    console.error('[ABSENSI] point update error:', err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui titik absensi' });
  }
});

// POST /api/absensi/points/:id/toggle — buka/tutup titik absensi
router.post('/:id/toggle', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Titik absensi tidak ditemukan' });

    const next = Number(existing.is_active) ? 0 : 1;
    await absensiDb
      .prepare('UPDATE absensi_points SET is_active = ?, updated_at = ? WHERE id = ?')
      .run(next, wibStamp().datetime, id);

    res.json({
      success: true,
      message: next ? 'Titik absensi dibuka' : 'Titik absensi ditutup',
      data: { id, is_active: next },
    });
  } catch (err) {
    console.error('[ABSENSI] point toggle error:', err);
    res.status(500).json({ success: false, message: 'Gagal mengubah status titik' });
  }
});

/**
 * POST /api/absensi/points/:id/regenerate-code — ganti barcode lokasi (admin saja).
 */
router.post('/:id/regenerate-code', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Titik absensi tidak ditemukan' });

    let code = generatePointCode();
    for (let i = 0; i < 20; i++) {
      const dup = await absensiDb.prepare('SELECT id FROM absensi_points WHERE code = ? AND id <> ?').get(code, id);
      if (!dup) break;
      code = generatePointCode();
    }

    await absensiDb
      .prepare('UPDATE absensi_points SET code = ?, updated_at = ? WHERE id = ?')
      .run(code, wibStamp().datetime, id);

    res.json({
      success: true,
      message: 'Barcode lokasi diperbarui — cetak ulang barcode baru',
      data: { id, code },
    });
  } catch (err) {
    console.error('[ABSENSI] point regenerate error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat barcode baru' });
  }
});

// DELETE /api/absensi/points/:id — hapus titik beserta recordnya (admin saja)
router.delete('/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Titik absensi tidak ditemukan' });

    await absensiDb.batch([
      { sql: 'DELETE FROM absensi_records WHERE point_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_scan_logs WHERE point_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_logs WHERE point_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_points WHERE id = ?', args: [id] },
    ]);

    res.json({ success: true, message: 'Titik absensi dan datanya dihapus' });
  } catch (err) {
    console.error('[ABSENSI] point delete error:', err);
    res.status(500).json({ success: false, message: 'Gagal menghapus titik absensi' });
  }
});

export default router;
