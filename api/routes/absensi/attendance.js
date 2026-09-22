/**
 * Absensi — /api/absensi/attendance/*
 *
 * Alur utama: anggota LOGIN, lalu SCAN barcode lokasi (titik absensi).
 * Identitas pencatat diambil dari token login — bukan dari isi barcode —
 * sehingga kehadiran tidak bisa dipalsukan meski barcode sama untuk semua orang.
 */

import express from 'express';
import absensiDb from '../../database/absensiDb.js';
import { authenticateAbsensi, requireAbsensiKoordinator } from '../../middleware/absensiAuth.js';
import { wibStamp, wibPayload } from '../../utils/wib.js';

const router = express.Router();

// Batas panjang kode dari hasil scan (jangan menerima input raksasa dari QR)
const MAX_CODE_LENGTH = 64;

const normalizeCode = (v) => String(v || '').trim().toUpperCase().slice(0, MAX_CODE_LENGTH);

/** Susun tampilan satu record kehadiran (siap dikirim ke frontend). */
function formatRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    point_id: row.point_id,
    user_id: row.user_id,
    point_name: row.point_name || null,
    point_code: row.point_code || null,
    point_location: row.point_location || null,
    full_name: row.full_name || null,
    username: row.username || null,
    division: row.division || null,
    company: row.company || null,
    member_type: row.member_type || null,
    method: row.method || 'scan',
    scanned_at: row.scanned_at,                 // 'YYYY-MM-DD HH:mm:ss' WIB
    scan_date: row.scan_date,                   // 'YYYY-MM-DD' WIB
    scanned_at_display: row.scanned_at_display || `${row.scanned_at} WIB`,
    wib: wibPayload(row.scanned_at),
    tz_label: row.tz_label || 'WIB (GMT+7)',
  };
}

/**
 * POST /api/absensi/attendance/scan
 * Body: { point_code }
 * Anggota (yang sedang login) memindai barcode lokasi → otomatis tercatat hadir.
 */
router.post('/scan', authenticateAbsensi, async (req, res) => {
  try {
    const code = normalizeCode(req.body?.point_code || req.body?.code);
    if (!code) {
      return res.status(400).json({ success: false, message: 'Kode barcode tidak terbaca. Coba pindai ulang' });
    }

    const point = await absensiDb.prepare('SELECT * FROM absensi_points WHERE code = ?').get(code);
    if (!point) {
      return res.status(404).json({
        success: false,
        status: 'point_not_found',
        message: 'Barcode tidak dikenal. Pastikan memindai barcode yang benar',
      });
    }
    if (!Number(point.is_active)) {
      return res.status(400).json({
        success: false,
        status: 'point_closed',
        message: `Absensi di "${point.name}" sedang ditutup`,
      });
    }

    const user = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(req.absensiUser.id);
    if (!user) {
      return res.status(404).json({ success: false, status: 'user_not_found', message: 'Akun tidak ditemukan' });
    }
    if (!Number(user.is_active)) {
      return res.status(403).json({
        success: false,
        status: 'user_inactive',
        message: 'Akun Anda dinonaktifkan. Hubungi admin/koordinator',
      });
    }

    const now = wibStamp(new Date());
    const existing = await absensiDb
      .prepare('SELECT * FROM absensi_records WHERE point_id = ? AND user_id = ?')
      .get(point.id, user.id);

    // Mode single: satu kali per anggota per titik
    if (existing && String(point.scan_mode || 'single') === 'single') {
      return res.status(400).json({
        success: false,
        status: 'already_scanned',
        message: `Anda sudah absen di "${point.name}"`,
        data: {
          full_name: user.full_name,
          division: user.division,
          point_name: point.name,
          scanned_at: existing.scanned_at,
          scan_time: existing.scanned_at ? String(existing.scanned_at).slice(11, 16) : null,
          scanned_at_display: existing.scanned_at_display || `${existing.scanned_at} WIB`,
          wib: wibPayload(existing.scanned_at),
        },
      });
    }

    if (existing) {
      // Mode multi: boleh berulang — tambah hitungan + catat di log scan
      await absensiDb.prepare(`
        UPDATE absensi_records
        SET scan_count = COALESCE(scan_count, 1) + 1, scanned_at = ?, scan_date = ?,
            scanned_at_display = ?, tz_label = ?
        WHERE id = ?
      `).run(now.datetime, now.date, now.display, now.label, existing.id);
    } else {
      await absensiDb.prepare(`
        INSERT INTO absensi_records
          (point_id, user_id, method, recorded_by, scan_count, scanned_at, scan_date, scanned_at_display, tz_label, created_at)
        VALUES (?, ?, 'scan', ?, 1, ?, ?, ?, ?, ?)
      `).run(point.id, user.id, req.absensiUser.id, now.datetime, now.date, now.display, now.label, now.datetime);
    }

    // Riwayat scan (untuk mode multi sekaligus jejak audit)
    await absensiDb.prepare(`
      INSERT INTO absensi_scan_logs
        (point_id, user_id, method, recorded_by, scanned_at, scan_date, scanned_at_display, created_at)
      VALUES (?, ?, 'scan', ?, ?, ?, ?, ?)
    `).run(point.id, user.id, req.absensiUser.id, now.datetime, now.date, now.display, now.datetime);

    await absensiDb.prepare(`
      INSERT INTO absensi_logs (user_id, point_id, action, actor_id, created_at, created_at_display)
      VALUES (?, ?, 'scan', ?, ?, ?)
    `).run(user.id, point.id, req.absensiUser.id, now.datetime, now.display);

    res.json({
      success: true,
      status: existing ? 'rescan_success' : 'success',
      message: existing
        ? `Absen ulang tercatat di "${point.name}"`
        : `Absensi berhasil di "${point.name}"`,
      data: {
        full_name: user.full_name,
        username: user.username,
        division: user.division,
        company: user.company,
        member_type: user.member_type,
        point_name: point.name,
        point_location: point.location,
        scan_mode: point.scan_mode,
        scanned_at: now.datetime,
        scan_date: now.date,
        scan_time: now.timeShort,
        scanned_at_display: now.display,
        tz_label: now.label,
        wib: wibPayload(now.datetime),
      },
      server_time: now,
    });
  } catch (err) {
    console.error('[ABSENSI] scan error:', err);
    res.status(500).json({ success: false, message: 'Gagal mencatat absensi' });
  }
});

/**
 * GET /api/absensi/attendance/me — riwayat kehadiran anggota yang sedang login.
 * Dipakai halaman "Absensi Saya".
 */
router.get('/me', authenticateAbsensi, async (req, res) => {
  try {
    const rows = await absensiDb.prepare(`
      SELECT r.*, p.name AS point_name, p.code AS point_code, p.location AS point_location,
             u.full_name, u.username, u.division, u.company, u.member_type
      FROM absensi_records r
      JOIN absensi_points p ON p.id = r.point_id
      JOIN absensi_users u ON u.id = r.user_id
      WHERE r.user_id = ?
      ORDER BY r.scanned_at DESC
    `).all(req.absensiUser.id);

    const totalPoints = await absensiDb
      .prepare('SELECT COUNT(*) AS n FROM absensi_points WHERE is_active = 1')
      .get();

    res.json({
      success: true,
      data: {
        records: rows.map(formatRecord),
        attended: rows.length,
        total_points: Number(totalPoints?.n || 0),
      },
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] me records error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat riwayat absensi' });
  }
});

/**
 * GET /api/absensi/attendance/live — kehadiran terbaru untuk dashboard.
 * Query: ?point_id=&date=&limit=
 */
router.get('/live', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const pointId = parseInt(req.query.point_id, 10) || 0;
    const date = String(req.query.date || '').trim() || wibStamp().date;
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const where = ['r.scan_date = ?'];
    const args = [date];
    if (pointId) {
      where.push('r.point_id = ?');
      args.push(pointId);
    }

    const rows = await absensiDb.prepare(`
      SELECT r.*, p.name AS point_name, p.code AS point_code, p.location AS point_location,
             u.full_name, u.username, u.division, u.company, u.member_type
      FROM absensi_records r
      JOIN absensi_points p ON p.id = r.point_id
      JOIN absensi_users u ON u.id = r.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY r.scanned_at DESC
      LIMIT ?
    `).all(...args, limit);

    res.json({ success: true, data: rows.map(formatRecord), date, server_time: wibStamp() });
  } catch (err) {
    console.error('[ABSENSI] live error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat kehadiran terbaru' });
  }
});

/**
 * POST /api/absensi/attendance/manual
 * Body: { point_id, user_id }
 * Koordinator/admin mencatatkan kehadiran atas nama anggota (mis. barcode rusak).
 */
router.post('/manual', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const pointId = parseInt(req.body?.point_id, 10);
    const userId = parseInt(req.body?.user_id, 10);

    if (!pointId || !userId) {
      return res.status(400).json({ success: false, message: 'Titik absensi dan anggota wajib dipilih' });
    }

    const point = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(pointId);
    if (!point) return res.status(404).json({ success: false, message: 'Titik absensi tidak ditemukan' });

    const user = await absensiDb.prepare('SELECT * FROM absensi_users WHERE id = ?').get(userId);
    if (!user) return res.status(404).json({ success: false, message: 'Anggota tidak ditemukan' });

    const now = wibStamp(new Date());
    const existing = await absensiDb
      .prepare('SELECT * FROM absensi_records WHERE point_id = ? AND user_id = ?')
      .get(pointId, userId);

    if (existing) {
      return res.status(400).json({
        success: false,
        status: 'already_scanned',
        message: `${user.full_name} sudah tercatat hadir di "${point.name}"`,
        data: { scanned_at: existing.scanned_at, scanned_at_display: existing.scanned_at_display },
      });
    }

    await absensiDb.prepare(`
      INSERT INTO absensi_records
        (point_id, user_id, method, recorded_by, scan_count, scanned_at, scan_date, scanned_at_display, tz_label, created_at)
      VALUES (?, ?, 'manual', ?, 1, ?, ?, ?, ?, ?)
    `).run(pointId, userId, req.absensiUser.id, now.datetime, now.date, now.display, now.label, now.datetime);

    await absensiDb.prepare(`
      INSERT INTO absensi_logs (user_id, point_id, action, actor_id, created_at, created_at_display)
      VALUES (?, ?, 'manual', ?, ?, ?)
    `).run(userId, pointId, req.absensiUser.id, now.datetime, now.display);

    res.json({
      success: true,
      message: `Kehadiran ${user.full_name} dicatat manual di "${point.name}"`,
      data: {
        full_name: user.full_name,
        division: user.division,
        company: user.company,
        point_name: point.name,
        scanned_at: now.datetime,
        scan_time: now.timeShort,
        scanned_at_display: now.display,
        tz_label: now.label,
        wib: wibPayload(now.datetime),
      },
    });
  } catch (err) {
    console.error('[ABSENSI] manual error:', err);
    res.status(500).json({ success: false, message: 'Gagal mencatat kehadiran manual' });
  }
});

/**
 * POST /api/absensi/attendance/undo
 * Body: { record_id, reason? }
 * Batalkan satu record kehadiran (koordinator/admin).
 */
router.post('/undo', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const recordId = parseInt(req.body?.record_id, 10);
    const reason = String(req.body?.reason || '').trim().slice(0, 200) || null;

    if (!recordId) return res.status(400).json({ success: false, message: 'Record absensi tidak valid' });

    const record = await absensiDb.prepare('SELECT * FROM absensi_records WHERE id = ?').get(recordId);
    if (!record) return res.status(404).json({ success: false, message: 'Record absensi tidak ditemukan' });

    const now = wibStamp(new Date());

    await absensiDb.batch([
      { sql: 'DELETE FROM absensi_records WHERE id = ?', args: [recordId] },
      {
        sql: `INSERT INTO absensi_logs (user_id, point_id, action, actor_id, note, created_at, created_at_display)
              VALUES (?, ?, 'undo', ?, ?, ?, ?)`,
        args: [record.user_id, record.point_id, req.absensiUser.id, reason, now.datetime, now.display],
      },
    ]);

    res.json({ success: true, message: 'Kehadiran dibatalkan', data: { record_id: recordId } });
  } catch (err) {
    console.error('[ABSENSI] undo error:', err);
    res.status(500).json({ success: false, message: 'Gagal membatalkan kehadiran' });
  }
});

/**
 * GET /api/absensi/attendance/records
 * Daftar kehadiran dengan filter: ?point_id=&date=&search=&page=&limit=
 */
router.get('/records', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const pointId = parseInt(req.query.point_id, 10) || 0;
    const date = String(req.query.date || '').trim();
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    const where = [];
    const args = [];
    if (pointId) { where.push('r.point_id = ?'); args.push(pointId); }
    if (date) { where.push('r.scan_date = ?'); args.push(date); }
    if (search) {
      where.push('(u.full_name LIKE ? OR u.division LIKE ? OR u.company LIKE ? OR u.username LIKE ?)');
      const like = `%${search}%`;
      args.push(like, like, like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const totalRow = await absensiDb.prepare(`
      SELECT COUNT(*) AS n FROM absensi_records r
      JOIN absensi_users u ON u.id = r.user_id
      ${whereSql}
    `).get(...args);

    const rows = await absensiDb.prepare(`
      SELECT r.*, p.name AS point_name, p.code AS point_code, p.location AS point_location,
             u.full_name, u.username, u.division, u.company, u.member_type
      FROM absensi_records r
      JOIN absensi_points p ON p.id = r.point_id
      JOIN absensi_users u ON u.id = r.user_id
      ${whereSql}
      ORDER BY r.scanned_at DESC
      LIMIT ? OFFSET ?
    `).all(...args, limit, offset);

    const total = Number(totalRow?.n || 0);
    res.json({
      success: true,
      data: rows.map(formatRecord),
      pagination: { page, limit, total, total_pages: Math.max(1, Math.ceil(total / limit)) },
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] records error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat data kehadiran' });
  }
});

/**
 * GET /api/absensi/attendance/matrix
 * Matriks anggota × titik absensi. Query: ?date=&point_ids=1,2,3
 */
router.get('/matrix', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const date = String(req.query.date || '').trim() || wibStamp().date;

    const points = await absensiDb.prepare(`
      SELECT id, code, name, location, scan_mode FROM absensi_points
      WHERE is_active = 1 ORDER BY display_order ASC, id ASC
    `).all();

    const members = await absensiDb.prepare(`
      SELECT id, full_name, username, division, company, member_type
      FROM absensi_users WHERE role = 'anggota' AND is_active = 1
      ORDER BY full_name ASC
    `).all();

    const records = await absensiDb.prepare(`
      SELECT user_id, point_id, scanned_at FROM absensi_records WHERE scan_date = ?
    `).all(date);

    const map = {};
    for (const r of records) {
      map[`${r.user_id}:${r.point_id}`] = r.scanned_at;
    }

    res.json({
      success: true,
      data: {
        date,
        points: points.map((p) => ({ id: p.id, code: p.code, name: p.name, location: p.location })),
        members: members.map((m) => ({
          ...m,
          attendance: Object.fromEntries(
            points.map((p) => [p.id, map[`${m.id}:${p.id}`] || null])
          ),
          attended_count: points.filter((p) => map[`${m.id}:${p.id}`]).length,
        })),
      },
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] matrix error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat matriks kehadiran' });
  }
});

export { formatRecord };
export default router;

