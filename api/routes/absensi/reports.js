/**
 * Laporan ABSENSI — /api/absensi/reports/*
 * Dipakai admin & koordinator untuk menarik rekap:
 *  - Berapa orang yang absen per barcode/titik absensi
 *  - Siapa yang sudah hadir dan siapa yang belum
 *  - Export CSV (semua waktu berlabel WIB)
 * Plus Laporan Konsumsi (/consumption/*) — rekap pengambilan konsumsi.
 */

import express from 'express';
import absensiDb from '../../database/absensiDb.js';
import { authenticateAbsensi, requireAbsensiKoordinator } from '../../middleware/absensiAuth.js';
import { wibStamp, wibPayload } from '../../utils/wib.js';

const router = express.Router();

/** Escape satu nilai untuk CSV (aman dibuka di Excel). */
const csvCell = (value) => {
  const s = value === null || value === undefined ? '' : String(value);
  return `"${s.replace(/"/g, '""')}"`;
};

const csvRow = (cells) => cells.map(csvCell).join(',');

// CSV dikirim dengan BOM agar Excel membaca UTF-8 dengan benar
const sendCsv = (res, filename, lines) => {
  const csv = `\uFEFF${lines.join('\r\n')}`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
};

// GET /api/absensi/reports/dates — daftar tanggal WIB yang punya data absensi
router.get('/dates', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const rows = await absensiDb.prepare(`
      SELECT DISTINCT scan_date FROM absensi_records
      WHERE scan_date IS NOT NULL ORDER BY scan_date DESC LIMIT 60
    `).all();
    res.json({ success: true, data: rows.map((r) => r.scan_date), server_time: wibStamp() });
  } catch (err) {
    console.error('[ABSENSI] dates error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat daftar tanggal' });
  }
});

/**
 * GET /api/absensi/reports/overview?date=
 * Angka utama: total anggota terdaftar, sudah absen, belum absen, persentase.
 */
router.get('/overview', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const date = String(req.query.date || '').trim() || wibStamp().date;

    const totalMembers = await absensiDb.prepare(`
      SELECT COUNT(*) AS n FROM absensi_users WHERE role = 'anggota' AND is_active = 1
    `).get();

    const totalPoints = await absensiDb
      .prepare('SELECT COUNT(*) AS n FROM absensi_points WHERE is_active = 1')
      .get();

    // Anggota unik yang sudah absen (minimal di satu titik) pada tanggal tersebut
    const attendedMembers = await absensiDb.prepare(`
      SELECT COUNT(DISTINCT user_id) AS n FROM absensi_records WHERE scan_date = ?
    `).get(date);

    const totalRecords = await absensiDb.prepare(`
      SELECT COUNT(*) AS n FROM absensi_records WHERE scan_date = ?
    `).get(date);

    // Pecahan per jenis anggota (Talent/Panitia) yang hadir
    const byType = await absensiDb.prepare(`
      SELECT u.member_type AS member_type, COUNT(DISTINCT u.id) AS n
      FROM absensi_records r
      JOIN absensi_users u ON u.id = r.user_id
      WHERE r.scan_date = ?
      GROUP BY u.member_type
    `).all(date);

    // Kehadiran per jam WIB (diambil dari jam pada scanned_at)
    const byHour = await absensiDb.prepare(`
      SELECT substr(scanned_at, 12, 2) AS hour, COUNT(*) AS n
      FROM absensi_records WHERE scan_date = ?
      GROUP BY hour ORDER BY hour ASC
    `).all(date);

    const total = Number(totalMembers?.n || 0);
    const attended = Number(attendedMembers?.n || 0);

    res.json({
      success: true,
      data: {
        date,
        date_wib: `${date} WIB`,
        total_members: total,
        attended_members: attended,
        absent_members: Math.max(0, total - attended),
        attendance_percent: total ? Math.round((attended / total) * 1000) / 10 : 0,
        total_points: Number(totalPoints?.n || 0),
        total_records: Number(totalRecords?.n || 0),
        by_member_type: byType.map((r) => ({ member_type: r.member_type || 'tidak diketahui', count: Number(r.n) })),
        by_hour: byHour.map((r) => ({ hour: `${r.hour}:00`, count: Number(r.n) })),
      },
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] overview error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat ringkasan absensi' });
  }
});

/**
 * GET /api/absensi/reports/by-point?date=
 * "Berapa orang absen di setiap barcode/titik" — inti kebutuhan laporan admin.
 */
router.get('/by-point', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const date = String(req.query.date || '').trim() || wibStamp().date;

    const totalMembers = await absensiDb.prepare(`
      SELECT COUNT(*) AS n FROM absensi_users WHERE role = 'anggota' AND is_active = 1
    `).get();
    const total = Number(totalMembers?.n || 0);

    const rows = await absensiDb.prepare(`
      SELECT p.id, p.code, p.name, p.location, p.point_type, p.scan_mode, p.is_active,
             (SELECT COUNT(*) FROM absensi_records r WHERE r.point_id = p.id AND r.scan_date = ?) AS attended,
             (SELECT MAX(r.scanned_at) FROM absensi_records r WHERE r.point_id = p.id AND r.scan_date = ?) AS last_scan
      FROM absensi_points p
      ORDER BY p.display_order ASC, p.id ASC
    `).all(date, date);

    res.json({
      success: true,
      data: rows.map((r) => {
        const attended = Number(r.attended || 0);
        return {
          id: r.id,
          code: r.code,
          name: r.name,
          location: r.location,
          point_type: r.point_type,
          scan_mode: r.scan_mode,
          is_active: Number(r.is_active) ? 1 : 0,
          attended,
          total_members: total,
          absent: Math.max(0, total - attended),
          percent: total ? Math.round((attended / total) * 1000) / 10 : 0,
          last_scan: r.last_scan,
          last_scan_wib: r.last_scan ? wibPayload(r.last_scan) : null,
        };
      }),
      date,
      date_wib: `${date} WIB`,
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] by-point error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat rekap per titik' });
  }
});

/**
 * GET /api/absensi/reports/absent?point_id=&date=
 * Daftar anggota yang BELUM absen di titik tertentu (untuk follow-up).
 */
router.get('/absent', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const pointId = parseInt(req.query.point_id, 10) || 0;
    const date = String(req.query.date || '').trim() || wibStamp().date;

    let point = null;
    if (pointId) {
      point = await absensiDb.prepare('SELECT * FROM absensi_points WHERE id = ?').get(pointId);
      if (!point) return res.status(404).json({ success: false, message: 'Titik absensi tidak ditemukan' });
    }

    // Anggota aktif yang BELUM absen pada tanggal `date`
    // (di titik tertentu bila point_id diberikan, atau di titik mana pun bila tidak).
    const rows = await absensiDb.prepare(`
      SELECT u.id, u.full_name, u.username, u.email, u.phone, u.division, u.company, u.member_type
      FROM absensi_users u
      WHERE u.role = 'anggota' AND u.is_active = 1
        AND NOT EXISTS (
          SELECT 1 FROM absensi_records r
          WHERE r.user_id = u.id AND r.scan_date = ?
            ${pointId ? 'AND r.point_id = ?' : ''}
        )
      ORDER BY u.full_name ASC
    `).all(...(pointId ? [date, pointId] : [date]));

    res.json({
      success: true,
      data: rows,
      meta: {
        point: point ? { id: point.id, name: point.name, code: point.code, location: point.location } : null,
        date,
        date_wib: `${date} WIB`,
        count: rows.length,
      },
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] absent error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat daftar belum absen' });
  }
});

/**
 * GET /api/absensi/reports/export?date=&point_id=&type=
 * Export CSV untuk Excel. SEMUA kolom waktu memakai WIB (GMT+7).
 * type=records (default) → daftar kehadiran detail
 * type=by-point          → rekap berapa orang absen per barcode/titik
 */
router.get('/export', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const date = String(req.query.date || '').trim();
    const pointId = parseInt(req.query.point_id, 10) || 0;
    const type = String(req.query.type || 'records').trim().toLowerCase();

    // --- Rekap per titik (berapa orang absen per barcode) ---
    if (type === 'by-point') {
      const targetDate = date || wibStamp().date;
      const totalMembers = await absensiDb.prepare(`
        SELECT COUNT(*) AS n FROM absensi_users WHERE role = 'anggota' AND is_active = 1
      `).get();
      const total = Number(totalMembers?.n || 0);

      const rows = await absensiDb.prepare(`
        SELECT p.code, p.name, p.location, p.point_type, p.scan_mode,
               (SELECT COUNT(*) FROM absensi_records r WHERE r.point_id = p.id AND r.scan_date = ?) AS attended,
               (SELECT MAX(r.scanned_at) FROM absensi_records r WHERE r.point_id = p.id AND r.scan_date = ?) AS last_scan
        FROM absensi_points p ORDER BY p.display_order ASC, p.id ASC
      `).all(targetDate, targetDate);

      const lines = [
        csvRow(['REKAP ABSENSI PER BARCODE / TITIK']),
        csvRow(['Tanggal (WIB)', targetDate]),
        csvRow(['Total anggota terdaftar', total]),
        '',
        csvRow(['Kode Barcode', 'Nama Titik', 'Lokasi', 'Mode Scan', 'Jumlah Hadir', 'Belum Hadir', 'Persentase (%)', 'Scan Terakhir (WIB)']),
        ...rows.map((r) => csvRow([
          r.code,
          r.name,
          r.location || '-',
          r.scan_mode,
          Number(r.attended || 0),
          Math.max(0, total - Number(r.attended || 0)),
          total ? Math.round((Number(r.attended || 0) / total) * 1000) / 10 : 0,
          r.last_scan ? `${r.last_scan} WIB` : '-',
        ])),
      ];
      return sendCsv(res, `rekap-absensi-per-titik-${targetDate}.csv`, lines);
    }

    // --- Daftar kehadiran detail per orang ---
    const where = [];
    const args = [];
    if (date) { where.push('r.scan_date = ?'); args.push(date); }
    if (pointId) { where.push('r.point_id = ?'); args.push(pointId); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await absensiDb.prepare(`
      SELECT r.scanned_at, r.scan_date, r.method, r.scan_count, r.tz_label,
             p.code AS point_code, p.name AS point_name, p.location AS point_location,
             u.full_name, u.username, u.email, u.phone, u.division, u.company, u.member_type,
             o.full_name AS recorded_by_name
      FROM absensi_records r
      JOIN absensi_points p ON p.id = r.point_id
      JOIN absensi_users u ON u.id = r.user_id
      LEFT JOIN absensi_users o ON o.id = r.recorded_by
      ${whereSql}
      ORDER BY r.scanned_at ASC
    `).all(...args);

    const lines = [
      csvRow(['DAFTAR KEHADIRAN ABSENSI']),
      csvRow(['Periode', date ? `${date} (WIB)` : 'Semua data']),
      csvRow(['Zona waktu', 'WIB (GMT+7)']),
      '',
      csvRow([
        'Tanggal (WIB)', 'Jam (WIB)', 'Nama', 'Username', 'Jenis Anggota', 'Divisi',
        'Perusahaan', 'Email', 'No HP', 'Kode Barcode', 'Titik Absensi', 'Lokasi',
        'Metode', 'Jumlah Scan', 'Dicatat Oleh', 'Label Zona Waktu',
      ]),
      ...rows.map((r) => csvRow([
        r.scan_date || (r.scanned_at ? String(r.scanned_at).slice(0, 10) : '-'),
        r.scanned_at ? String(r.scanned_at).slice(11, 19) : '-',
        r.full_name,
        r.username,
        r.member_type || '-',
        r.division || '-',
        r.company || '-',
        r.email || '-',
        r.phone || '-',
        r.point_code,
        r.point_name,
        r.point_location || '-',
        r.method === 'manual' ? 'Manual' : 'Scan',
        Number(r.scan_count || 1),
        r.recorded_by_name || '-',
        r.tz_label || 'WIB (GMT+7)',
      ])),
    ];

    const suffix = [date || 'semua', pointId ? `titik-${pointId}` : ''].filter(Boolean).join('-');
    return sendCsv(res, `absensi-${suffix}.csv`, lines);
  } catch (err) {
    console.error('[ABSENSI] export error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat file export' });
  }
});

// GET /api/absensi/reports/consumption/overview — rekap pengambilan konsumsi (staff)
// Query: ?point_id= (opsional filter satu titik)
router.get('/consumption/overview', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const pointId = req.query.point_id ? parseInt(req.query.point_id, 10) : null;

    const points = pointId
      ? await absensiDb.prepare('SELECT * FROM absensi_consumption_points WHERE id = ?').all(pointId)
      : await absensiDb.prepare('SELECT * FROM absensi_consumption_points ORDER BY is_active DESC, id DESC').all();

    const rows = [];
    let totalPax = 0;
    for (const p of points) {
      const taken = await absensiDb.prepare('SELECT COUNT(*) AS n FROM absensi_consumption_logs WHERE point_id = ?').get(p.id);
      const paxRow = await absensiDb.prepare('SELECT COALESCE(SUM(pax), 0) AS total_pax FROM absensi_consumption_logs WHERE point_id = ?').get(p.id);
      const last = await absensiDb.prepare('SELECT MAX(scanned_at) AS t FROM absensi_consumption_logs WHERE point_id = ?').get(p.id);
      // Form absensi yang memakai titik ini (barcode terhubung ke form)
      const linkedForm = await absensiDb.prepare(`
        SELECT id, title, is_active FROM absensi_attendance_forms
        WHERE consumption_point_id = ? ORDER BY id DESC LIMIT 1
      `).get(p.id);
      rows.push({
        id: p.id,
        code: p.code,
        name: p.name,
        description: p.description,
        is_active: Number(p.is_active) ? 1 : 0,
        taken_count: Number(taken?.n || 0),
        total_pax: Number(paxRow?.total_pax || 0),
        last_taken: last?.t || null,
        linked_form: linkedForm ? { id: linkedForm.id, title: linkedForm.title, is_active: Number(linkedForm.is_active) ? 1 : 0 } : null,
      });
      totalPax += Number(paxRow?.total_pax || 0);
    }

    const totalTaken = rows.reduce((a, r) => a + r.taken_count, 0);
    res.json({
      success: true,
      data: { points: rows, total_points: rows.length, total_taken: totalTaken, total_pax: totalPax },
      server_time: wibStamp(),
    });
  } catch (err) {
    console.error('[ABSENSI] consumption overview error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat laporan konsumsi' });
  }
});

// GET /api/absensi/reports/consumption/export — unduh CSV rekap konsumsi (staff)
// Query: ?point_id= (opsional)
router.get('/consumption/export', authenticateAbsensi, requireAbsensiKoordinator, async (req, res) => {
  try {
    const pointId = req.query.point_id ? parseInt(req.query.point_id, 10) : null;
    const rows = pointId
      ? await absensiDb.prepare(`
          SELECT l.scanned_at, l.scan_date, l.method, l.attendance_status, l.pax,
                 p.code AS point_code, p.name AS point_name,
                 u.full_name, u.username, u.division, u.company, u.member_type,
                 f.id AS form_id, f.title AS form_title
          FROM absensi_consumption_logs l
          JOIN absensi_consumption_points p ON p.id = l.point_id
          JOIN absensi_users u ON u.id = l.user_id
          LEFT JOIN absensi_attendance_forms f ON f.consumption_point_id = p.id
          WHERE l.point_id = ?
          ORDER BY l.scanned_at ASC
        `).all(pointId)
      : await absensiDb.prepare(`
          SELECT l.scanned_at, l.scan_date, l.method, l.attendance_status, l.pax,
                 p.code AS point_code, p.name AS point_name,
                 u.full_name, u.username, u.division, u.company, u.member_type,
                 f.id AS form_id, f.title AS form_title
          FROM absensi_consumption_logs l
          JOIN absensi_consumption_points p ON p.id = l.point_id
          JOIN absensi_users u ON u.id = l.user_id
          LEFT JOIN absensi_attendance_forms f ON f.consumption_point_id = p.id
          ORDER BY l.scanned_at ASC
        `).all();

    const lines = [
      csvRow(['LAPORAN KONSUMSI']),
      csvRow(['Zona waktu', 'WIB (GMT+7)']),
      csvRow(['Filter titik', pointId ? `ID ${pointId}` : 'Semua titik']),
      '',
      csvRow([
        'Tanggal (WIB)', 'Jam (WIB)', 'Nama', 'Username', 'Jenis Anggota', 'Divisi',
        'Perusahaan', 'Kode Barcode', 'Titik Konsumsi', 'Pax', 'Metode', 'Status Absensi',
        'Form Absensi', 'ID Form',
      ]),
      ...rows.map((r) => csvRow([
        r.scan_date || (r.scanned_at ? String(r.scanned_at).slice(0, 10) : '-'),
        r.scanned_at ? String(r.scanned_at).slice(11, 19) : '-',
        r.full_name,
        r.username,
        r.member_type || '-',
        r.division || '-',
        r.company || '-',
        r.point_code,
        r.point_name,
        r.pax || 1,
        r.method === 'manual' ? 'Manual' : 'Scan',
        r.attendance_status === 'hadir' ? 'Hadir' : r.attendance_status === 'tidak_hadir' ? 'Tidak Hadir' : '-',
        r.form_title || '-',
        r.form_id || '-',
      ])),
    ];
    return sendCsv(res, `laporan-konsumsi-${pointId ? `titik-${pointId}` : 'semua'}.csv`, lines);
  } catch (err) {
    console.error('[ABSENSI] consumption export error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat file export konsumsi' });
  }
});

export default router;
