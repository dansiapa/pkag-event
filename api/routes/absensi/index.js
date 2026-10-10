/**
 * Penggabung seluruh route modul ABSENSI.
 * Dipasang di aplikasi utama pada prefix /api/absensi (lihat api/index.js).
 */

import express from 'express';
import authRoutes from './auth.js';
import memberRoutes from './members.js';
import pointRoutes from './points.js';
import attendanceRoutes from './attendance.js';
import attendanceFormRoutes from './attendanceForms.js';
import consumptionRoutes from './consumption.js';
import reportRoutes from './reports.js';
import userRoutes from './users.js';
import { ensureAbsensiDb } from '../../database/absensiDb.js';
import { wibStamp } from '../../utils/wib.js';

const router = express.Router();

// Pastikan tabel absensi siap pada setiap request ke modul ini
router.use(ensureAbsensiDb);

// Info modul (tanpa autentikasi) — berguna untuk health check & verifikasi deploy
router.get('/health', (req, res) => {
  res.json({
    success: true,
    module: 'absensi',
    isolated: true,
    timezone: 'WIB (GMT+7)',
    server_time: wibStamp(),
  });
});

router.use('/auth', authRoutes);
router.use('/members', memberRoutes);
router.use('/points', pointRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/attendance-forms', attendanceFormRoutes);
router.use('/consumption', consumptionRoutes);
router.use('/reports', reportRoutes);
router.use('/users', userRoutes);

export default router;
