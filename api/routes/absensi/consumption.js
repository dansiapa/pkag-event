/**
 * Konsumsi (modul ABSENSI) — /api/absensi/consumption/*
 *
 * Alur (KETAT):
 *  - Admin membuat SATU titik konsumsi (barcode unik) yang ditempel di lokasi.
 *  - Anggota (login) memindai barcode itu. WAJIB status kehadiran 'hadir'
 *    pada form absensi terbaru. yang 'tidak_hadir' / belum isi -> DITOLAK
 *    (403 not_attending), kecuali ada izin khusus.
 *  - PENGECUALIAN: admin/koordinator memberi izin khusus per titik per user
 *    (tabel absensi_consumption_allowances) — user tersebut bisa SCAN sendiri
 *    meski tidak hadir/belum isi form. Tercatat sebagai 'izin khusus admin'.
 *  - Admin juga bisa OVERRIDE manual (tandai tangan) untuk kasus khusus.
 *
 * Catatan: pengecekan "hadir" memakai form absensi AKTIF terbaru (jendela buka).
 * Bila tidak ada form absensi yang relevan, pengambilan tetap diizinkan agar
 * operasional tidak terhenti (kecuali admin menuntut kehadiran).
 *
 * Modul terisolasi: hanya tabel absensi_*.
 */

import express from 'express';
import absensiDb, { generateConsumptionCode } from '../../database/absensiDb.js';
import {
  authenticateAbsensi,
  requireAbsensiAdmin,
} from '../../middleware/absensiAuth.js';
import { wibStamp, wibPayload } from '../../utils/wib.js';
import { generateQRDataURL } from '../../utils/qr.js';

const router = express.Router();

const clean = (v, max = 500) =>
  v === null || v === undefined ? null : String(v).trim().slice(0, max) || null;

const normalizeCode = (v) => String(v || '').trim().toUpperCase().slice(0, 64);

function decoratePoint(row, extra = {}) {
  if (!row) return row;
  return {
    ...row,
    is_active: Number(row.is_active) ? 1 : 0,
    created_at_wib: row.created_at ? wibPayload(row.created_at) : null,
    ...extra,
  };
}

/** Jumlah pengambilan untuk satu titik konsumsi. */
async function pointTakenCount(pointId) {
  const row = await absensiDb.prepare('SELECT COUNT(*) AS n FROM absensi_consumption_logs WHERE point_id = ?').get(pointId);
  return Number(row?.n || 0);
}

/**
 * Tentukan status kehadiran anggota pada form absensi yang relevan.
 * Prioritas:
 *  1. Jika titik konsumsi dimiliki 1 form (consumption_point_id) → pakai form
 *     ITU (barcode & form harus satu paket).
 *  2. Fallback: form AKTIF terbaru yang sudah diisi user.
 * Return: { status: 'hadir' | 'tidak_hadir' | 'none', form_id, form_title }
 */
async function resolveAttendance(userId, pointId = null) {
  if (pointId) {
    const owned = await absensiDb.prepare(`
      SELECT f.id AS form_id, f.title AS form_title, fr.attendance_status
      FROM absensi_attendance_forms f
      LEFT JOIN absensi_form_responses fr ON fr.form_id = f.id AND fr.user_id = ?
      WHERE f.consumption_point_id = ?
      ORDER BY f.id DESC
      LIMIT 1
    `).get(userId, pointId);
    if (owned) {
      return {
        status: owned.attendance_status || 'none',
        form_id: owned.form_id,
        form_title: owned.form_title,
      };
    }
  }
  const row = await absensiDb.prepare(`
    SELECT f.id AS form_id, f.title AS form_title, fr.attendance_status
    FROM absensi_form_responses fr
    JOIN absensi_attendance_forms f ON f.id = fr.form_id
    WHERE fr.user_id = ?
    ORDER BY f.id DESC
    LIMIT 1
  `).get(userId);
  if (!row) return { status: 'none', form_id: null, form_title: null };
  return { status: row.attendance_status, form_id: row.form_id, form_title: row.form_title };
}

// GET /api/absensi/consumption/points — daftar titik konsumsi + jumlah pengambilan (admin)
router.get('/points', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const rows = await absensiDb.prepare('SELECT * FROM absensi_consumption_points ORDER BY is_active DESC, id DESC').all();
    const out = [];
    for (const r of rows) out.push(decoratePoint(r, { taken_count: await pointTakenCount(r.id) }));
    res.json({ success: true, data: out, server_time: wibStamp() });
  } catch (err) {
    console.error('[ABSENSI] consumption points list error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat titik konsumsi' });
  }
});

// GET /api/absensi/consumption/points/:id — detail titik konsumsi (admin)
router.get('/points/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const row = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ success: false, message: 'Titik konsumsi tidak ditemukan' });
    res.json({ success: true, data: decoratePoint(row, { taken_count: await pointTakenCount(id) }) });
  } catch (err) {
    console.error('[ABSENSI] consumption point detail error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat titik konsumsi' });
  }
});

// GET /api/absensi/consumption/points/:id/qr — barcode konsumsi (PNG data URL) untuk dicetak (admin)
router.get('/points/:id/qr', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const row = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ success: false, message: 'Titik konsumsi tidak ditemukan' });
    const dataUrl = await generateQRDataURL(row.code);
    res.json({
      success: true,
      data: { point: decoratePoint(row), code: row.code, qr_image: dataUrl, hint: 'Cetak & tempel barcode ini di lokasi pengambilan konsumsi' },
    });
  } catch (err) {
    console.error('[ABSENSI] consumption qr error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat barcode konsumsi' });
  }
});

// POST /api/absensi/consumption/points — buat titik konsumsi (admin)
router.post('/points', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const name = clean(req.body?.name, 150);
    if (!name) return res.status(400).json({ success: false, message: 'Nama titik konsumsi wajib diisi' });
    const description = clean(req.body?.description, 500);
    const is_active = req.body?.is_active === false ? 0 : 1;

    let code = generateConsumptionCode();
    for (let i = 0; i < 20; i++) {
      const dup = await absensiDb.prepare('SELECT id FROM absensi_consumption_points WHERE code = ?').get(code);
      if (!dup) break;
      code = generateConsumptionCode();
    }

    const now = wibStamp();
    const result = await absensiDb.prepare(`
      INSERT INTO absensi_consumption_points (code, name, description, is_active, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(code, name, description, is_active, req.absensiUser.id, now.datetime, now.datetime);

    const created = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ success: true, message: 'Titik konsumsi dibuat', data: decoratePoint(created) });
  } catch (err) {
    console.error('[ABSENSI] consumption point create error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat titik konsumsi' });
  }
});

// PUT /api/absensi/consumption/points/:id — ubah titik konsumsi (admin)
router.put('/points/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Titik konsumsi tidak ditemukan' });
    const name = clean(req.body?.name ?? existing.name, 150);
    const description = req.body?.description === undefined ? existing.description : clean(req.body?.description, 500);
    const is_active = req.body?.is_active === undefined ? existing.is_active : (req.body?.is_active ? 1 : 0);
    const now = wibStamp();
    await absensiDb.prepare('UPDATE absensi_consumption_points SET name = ?, description = ?, is_active = ?, updated_at = ? WHERE id = ?')
      .run(name, description, is_active, now.datetime, id);
    const updated = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').get(id);
    res.json({ success: true, message: 'Titik konsumsi diperbarui', data: decoratePoint(updated) });
  } catch (err) {
    console.error('[ABSENSI] consumption point update error:', err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui titik konsumsi' });
  }
});

// POST /api/absensi/consumption/points/:id/toggle — buka/tutup titik konsumsi (admin)
router.post('/points/:id/toggle', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Titik konsumsi tidak ditemukan' });
    const next = Number(existing.is_active) ? 0 : 1;
    await absensiDb.prepare('UPDATE absensi_consumption_points SET is_active = ?, updated_at = ? WHERE id = ?').run(next, wibStamp().datetime, id);
    res.json({ success: true, message: next ? 'Titik konsumsi dibuka' : 'Titik konsumsi ditutup', data: { id, is_active: next } });
  } catch (err) {
    console.error('[ABSENSI] consumption point toggle error:', err);
    res.status(500).json({ success: false, message: 'Gagal mengubah status titik konsumsi' });
  }
});

// POST /api/absensi/consumption/points/:id/regenerate-code — ganti barcode konsumsi (admin)
router.post('/points/:id/regenerate-code', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Titik konsumsi tidak ditemukan' });
    let code = generateConsumptionCode();
    for (let i = 0; i < 20; i++) {
      const dup = await absensiDb.prepare('SELECT id FROM absensi_consumption_points WHERE code = ? AND id <> ?').get(code, id);
      if (!dup) break;
      code = generateConsumptionCode();
    }
    await absensiDb.prepare('UPDATE absensi_consumption_points SET code = ?, updated_at = ? WHERE id = ?').run(code, wibStamp().datetime, id);
    res.json({ success: true, message: 'Barcode konsumsi diperbarui — cetak ulang barcode baru', data: { id, code } });
  } catch (err) {
    console.error('[ABSENSI] consumption regenerate error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat barcode konsumsi baru' });
  }
});

// DELETE /api/absensi/consumption/points/:id — hapus titik + riwayat pengambilannya (admin)
router.delete('/points/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT id FROM absensi_consumption_points WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Titik konsumsi tidak ditemukan' });
    await absensiDb.batch([
      { sql: 'DELETE FROM absensi_consumption_logs WHERE point_id = ?', args: [id] },
      { sql: 'DELETE FROM absensi_consumption_points WHERE id = ?', args: [id] },
    ]);
    res.json({ success: true, message: 'Titik konsumsi dan riwayatnya dihapus' });
  } catch (err) {
    console.error('[ABSENSI] consumption point delete error:', err);
    res.status(500).json({ success: false, message: 'Gagal menghapus titik konsumsi' });
  }
});

/**
 * POST /api/absensi/consumption/scan
 * Body: { point_code, pax? }
 * KETAT: hanya anggota dengan status kehadiran 'hadir' pada form absensi
 * terbaru yang boleh scan. Pengecualian: baris izin khusus dari admin
 * (absensi_consumption_allowances) per titik per user.
 * Bisa multiple pax (default 1) untuk rekap konsumsi banyak orang sekaligus.
 */
router.post('/scan', authenticateAbsensi, async (req, res) => {
  try {
    const code = normalizeCode(req.body?.point_code || req.body?.code);
    if (!code) {
      return res.status(400).json({ success: false, message: 'Kode barcode tidak terbaca. Coba pindai ulang' });
    }

    const point = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE code = ?').get(code);
    if (!point) {
      return res.status(404).json({ success: false, status: 'point_not_found', message: 'Barcode konsumsi tidak dikenal' });
    }
    if (!Number(point.is_active)) {
      return res.status(400).json({ success: false, status: 'point_closed', message: `Pengambilan di "${point.name}" sedang ditutup` });
    }

    const user = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(req.absensiUser.id);
    if (!user) return res.status(404).json({ success: false, status: 'user_not_found', message: 'Akun tidak ditemukan' });
    if (!Number(user.is_active)) {
      return res.status(403).json({ success: false, status: 'user_inactive', message: 'Akun Anda dinonaktifkan' });
    }

    // Pax: jumlah konsumsi yang diambil (default 1, maksimal 50)
    const pax = Math.min(Math.max(parseInt(req.body?.pax, 10) || 1, 1), 50);

    // KETAT: cek kehadiran pada form yang MENYIMPAI barcode ini (fallback:
    // form terbaru yang diisi user) — wajib 'hadir', kecuali ada izin khusus
    // dari admin untuk titik ini.
    const att = await resolveAttendance(user.id, point.id);
    let viaAllowance = false;
    if (att.status !== 'hadir') {
      const allow = await absensiDb.prepare(
        'SELECT id, note FROM absensi_consumption_allowances WHERE point_id = ? AND user_id = ?'
      ).get(point.id, user.id);
      if (!allow) {
        return res.status(403).json({
          success: false,
          status: 'not_attending',
          attendance_status: att.status,
          message: att.status === 'tidak_hadir'
            ? 'Kamu terkonfirmasi TIDAK HADIR, sehingga tidak bisa mengambil konsumsi. Minta izin khusus ke admin bila perlu.'
            : 'Kamu belum mengisi form absensi (konfirmasi kehadiran). Isi form dulu atau minta izin khusus ke admin.',
        });
      }
      viaAllowance = true;
    }

    const now = wibStamp(new Date());
    await absensiDb.prepare(`
      INSERT INTO absensi_consumption_logs
        (point_id, user_id, pax, method, attendance_status, recorded_by, scanned_at, scan_date, scanned_at_display, note, created_at)
      VALUES (?, ?, ?, 'scan', ?, ?, ?, ?, ?, ?, ?)
    `).run(point.id, user.id, pax, att.status, req.absensiUser.id, now.datetime, now.date, now.display, viaAllowance ? 'izin khusus admin' : null, now.datetime);

    res.json({
      success: true,
      status: 'success',
      message: `Konsumsi ${pax} pax berhasil diambil di "${point.name}"`,
      data: {
        full_name: user.full_name,
        username: user.username,
        member_type: user.member_type,
        point_name: point.name,
        pax,
        attendance_status: att.status,
        via_allowance: viaAllowance,
        form_title: att.form_title,
        scanned_at: now.datetime,
        scan_time: now.timeShort,
        scanned_at_display: now.display,
        tz_label: now.label,
        wib: wibPayload(now.datetime),
      },
      server_time: now,
    });
  } catch (err) {
    console.error('[ABSENSI] consumption scan error:', err);
    res.status(500).json({ success: false, message: 'Gagal mencatat pengambilan konsumsi' });
  }
});

/**
 * POST /api/absensi/consumption/manual — admin OVERRIDE: tandai tangan pengambilan
 * untuk seorang anggota (mis. yang tidak sempat scan / tidak hadir tapi boleh ambil).
 * Body: { point_id, user_id, note }
 */
router.post('/manual', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const pointId = parseInt(req.body?.point_id, 10);
    const userId = parseInt(req.body?.user_id, 10);
    const note = clean(req.body?.note, 500);
    if (!pointId || !userId) {
      return res.status(400).json({ success: false, message: 'point_id dan user_id wajib diisi' });
    }

    const point = await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').get(pointId);
    if (!point) return res.status(404).json({ success: false, message: 'Titik konsumsi tidak ditemukan' });
    const user = await absensiDb.prepare('SELECT id, full_name FROM absensi_users WHERE id = ?').get(userId);
    if (!user) return res.status(404).json({ success: false, message: 'Anggota tidak ditemukan' });

    const already = await absensiDb.prepare('SELECT id FROM absensi_consumption_logs WHERE point_id = ? AND user_id = ?')
      .get(pointId, userId);
    if (already) {
      return res.status(400).json({ success: false, status: 'already_taken', message: 'Anggota sudah tercatat mengambil konsumsi di titik ini' });
    }

    const att = await resolveAttendance(userId, pointId);
    // Pax: jumlah konsumsi yang diambil (default 1, maksimal 50)
    const pax = Math.min(Math.max(parseInt(req.body?.pax, 10) || 1, 1), 50);
    const now = wibStamp(new Date());
    await absensiDb.prepare(`
      INSERT INTO absensi_consumption_logs
        (point_id, user_id, pax, method, attendance_status, recorded_by, scanned_at, scan_date, scanned_at_display, note, created_at)
      VALUES (?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?)
    `).run(pointId, userId, pax, att.status, req.absensiUser.id, now.datetime, now.date, now.display, note, now.datetime);

    res.status(201).json({
      success: true,
      message: `Pengambilan ${pax} pax untuk ${user.full_name} dicatat manual di "${point.name}"`,
      data: { point_id: pointId, user_id: userId, pax, method: 'manual', attendance_status: att.status, scanned_at: now.datetime },
    });
  } catch (err) {
    console.error('[ABSENSI] consumption manual error:', err);
    res.status(500).json({ success: false, message: 'Gagal mencatat pengambilan manual' });
  }
});

/**
 * GET /api/absensi/consumption/allowances?point_id=
 * Daftar izin khusus (admin): user yang boleh scan meski tidak hadir.
 */
router.get('/allowances', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const pointId = req.query.point_id ? parseInt(req.query.point_id, 10) : null;
    const rows = pointId
      ? await absensiDb.prepare(`
          SELECT a.*, u.full_name, u.username, u.member_type, u.division,
                 p.name AS point_name, p.code AS point_code,
                 o.full_name AS created_by_name
          FROM absensi_consumption_allowances a
          JOIN absensi_users u ON u.id = a.user_id
          JOIN absensi_consumption_points p ON p.id = a.point_id
          LEFT JOIN absensi_users o ON o.id = a.created_by
          WHERE a.point_id = ?
          ORDER BY a.created_at DESC
        `).all(pointId)
      : await absensiDb.prepare(`
          SELECT a.*, u.full_name, u.username, u.member_type, u.division,
                 p.name AS point_name, p.code AS point_code,
                 o.full_name AS created_by_name
          FROM absensi_consumption_allowances a
          JOIN absensi_users u ON u.id = a.user_id
          JOIN absensi_consumption_points p ON p.id = a.point_id
          LEFT JOIN absensi_users o ON o.id = a.created_by
          ORDER BY a.created_at DESC
        `).all();
    res.json({ success: true, data: rows, server_time: wibStamp() });
  } catch (err) {
    console.error('[ABSENSI] allowances list error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat izin khusus' });
  }
});

/**
 * POST /api/absensi/consumption/allowances — beri izin khusus (admin).
 * Body: { point_id, user_id, note } — user ini boleh SCAN meski tidak hadir.
 */
router.post('/allowances', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const pointId = parseInt(req.body?.point_id, 10);
    const userId = parseInt(req.body?.user_id, 10);
    const note = clean(req.body?.note, 500);
    if (!pointId || !userId) {
      return res.status(400).json({ success: false, message: 'point_id dan user_id wajib diisi' });
    }
    const point = await absensiDb.prepare('SELECT id, name FROM absensi_consumption_points WHERE id = ?').get(pointId);
    if (!point) return res.status(404).json({ success: false, message: 'Titik konsumsi tidak ditemukan' });
    const user = await absensiDb.prepare('SELECT id, full_name FROM absensi_users WHERE id = ?').get(userId);
    if (!user) return res.status(404).json({ success: false, message: 'Anggota tidak ditemukan' });
    const dup = await absensiDb.prepare(
      'SELECT id FROM absensi_consumption_allowances WHERE point_id = ? AND user_id = ?'
    ).get(pointId, userId);
    if (dup) return res.status(400).json({ success: false, status: 'already_allowed', message: 'Izin khusus sudah ada untuk user ini di titik ini' });
    const now = wibStamp(new Date());
    await absensiDb.prepare(`
      INSERT INTO absensi_consumption_allowances (point_id, user_id, note, created_by, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(pointId, userId, note, req.absensiUser.id, now.datetime);
    res.status(201).json({
      success: true,
      message: `${user.full_name} kini bisa scan di "${point.name}" meski tidak hadir`,
      data: { point_id: pointId, user_id: userId },
    });
  } catch (err) {
    console.error('[ABSENSI] allowance create error:', err);
    res.status(500).json({ success: false, message: 'Gagal memberi izin khusus' });
  }
});

// DELETE /api/absensi/consumption/allowances/:id — cabut izin khusus (admin)
router.delete('/allowances/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT id FROM absensi_consumption_allowances WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Izin khusus tidak ditemukan' });
    await absensiDb.prepare('DELETE FROM absensi_consumption_allowances WHERE id = ?').run(id);
    res.json({ success: true, message: 'Izin khusus dicabut' });
  } catch (err) {
    console.error('[ABSENSI] allowance delete error:', err);
    res.status(500).json({ success: false, message: 'Gagal mencabut izin khusus' });
  }
});

/**
 * GET /api/absensi/consumption/logs?point_id=
 * Daftar pengambilan (admin). Bisa difilter per titik konsumsi.
 */
router.get('/logs', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const pointId = req.query.point_id ? parseInt(req.query.point_id, 10) : null;
    const rows = pointId
      ? await absensiDb.prepare(`
          SELECT l.*, p.name AS point_name, p.code AS point_code,
                 u.full_name, u.username, u.division, u.company, u.member_type
          FROM absensi_consumption_logs l
          JOIN absensi_consumption_points p ON p.id = l.point_id
          JOIN absensi_users u ON u.id = l.user_id
          WHERE l.point_id = ?
          ORDER BY l.scanned_at DESC
        `).all(pointId)
      : await absensiDb.prepare(`
          SELECT l.*, p.name AS point_name, p.code AS point_code,
                 u.full_name, u.username, u.division, u.company, u.member_type
          FROM absensi_consumption_logs l
          JOIN absensi_consumption_points p ON p.id = l.point_id
          JOIN absensi_users u ON u.id = l.user_id
          ORDER BY l.scanned_at DESC
        `).all();

    res.json({
      success: true,
      data: rows.map((r) => ({
        ...r,
        scanned_at_display: r.scanned_at_display || `${r.scanned_at} WIB`,
        wib: wibPayload(r.scanned_at),
      })),
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] consumption logs error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat riwayat pengambilan' });
  }
});

// DELETE /api/absensi/consumption/logs/:id — hapus 1 catatan pengambilan (admin)
router.delete('/logs/:id', authenticateAbsensi, requireAbsensiAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await absensiDb.prepare('SELECT id FROM absensi_consumption_logs WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Catatan pengambilan tidak ditemukan' });
    await absensiDb.prepare('DELETE FROM absensi_consumption_logs WHERE id = ?').run(id);
    res.json({ success: true, message: 'Catatan pengambilan dihapus' });
  } catch (err) {
    console.error('[ABSENSI] consumption log delete error:', err);
    res.status(500).json({ success: false, message: 'Gagal menghapus catatan pengambilan' });
  }
});

export default router;
