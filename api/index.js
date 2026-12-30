import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';

import config from './config.js';
import { initDatabase } from './database/db.js';
import { initAbsensiDatabase } from './database/absensiDb.js';
import { idleMinutes } from './utils/sessions.js';
import { absensiIdleMinutes } from './middleware/absensiAuth.js';
import { sanitizeAll } from './middleware/validator.js';
import { snapshotRawBody } from './middleware/rawBody.js';

// Routes
import authRoutes from './routes/auth.js';
import eventsRoutes from './routes/events.js';
import eventsAdminRoutes from './routes/eventsAdmin.js';
import galleryRoutes from './routes/gallery.js';
import registrationsRoutes from './routes/registrations.js';
import checkinRoutes from './routes/checkin.js';
import settingsRoutes from './routes/settings.js';
import siteRoutes from './routes/site.js';
import usersRoutes from './routes/users.js';
import formsRoutes from './routes/forms.js';
import formsAdminRoutes from './routes/formsAdmin.js';
import formUploadsRoutes from './routes/formUploads.js';
import emailPrefixesRoutes from './routes/emailPrefixes.js';
import consumptionRoutes from './routes/consumption.js';
// Modul absensi TERPISAH (tabel, login, dan JWT sendiri) — tidak mengganggu
// route aplikasi event di atasnya.
import absensiRoutes from './routes/absensi/index.js';

const app = express();

// PENTING: server ini berjalan di belakang proxy (Vercel / reverse proxy),
// sehingga permintaan selalu membawa header X-Forwarded-For.
//
// Tanpa `trust proxy`, Express TIDAK mempercayai header tersebut dan
// `req.ip` mengembalikan IP internal server (::ffff:127.0.0.1) untuk SEMUA
// Pengunjung. Akibatnya:
//   - express-rate-limit salah menghitung kuota: satu orang bisa menghabiskan
//     kuota 20 upload/jam milik seluruh visitor lain (semua dianggap 1 IP),
//   - ERR_ERL_UNEXPECTED_X_FORWARDED_FOR terus dilempar di log.
//
// Nilai `1` berarti "percaya 1 hop" (proxy Vercel). Jangan pakai `true`:
// client bisa memalsukan X-Forwarded-For dan melewati rate limit dengan IP palsu.
app.set('trust proxy', 1);


// Health check - before everything
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    node: process.version,
    env: process.env.NODE_ENV || 'unknown',
    ip: req.ip,
  });
});

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false
}));

// CORS
app.use(cors({
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Batas idle sesi (menit) untuk timer auto-logout di browser — mengikuti env
// SESSION_IDLE_MINUTES / ABSENSI_SESSION_IDLE_MINUTES (publik, tanpa data rahasia).
app.get('/api/session-config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { idle_minutes: idleMinutes(), absensi_idle_minutes: absensiIdleMinutes() } });
});

// Body parsing
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Cookie parser
app.use(cookieParser(config.cookieSecret));

// Snapshot body asli SEBELUM sanitasi (dipakai modul form agar teks
// seperti ">500" atau "<500" tidak rusak oleh encoding XSS)
app.use(snapshotRawBody);

// Global input sanitization
app.use(sanitizeAll);

// Database initialization
let dbInitialized = false;
const initDb = async () => {
  if (!dbInitialized) {
    await initDatabase();
    dbInitialized = true;
    // Modul absensi ikut disiapkan (tabel + admin awal) pada request API
    // pertama, bukan baru saat /api/absensi dibuka. Gagal di sini tidak
    // menghentikan API event; route absensi akan mencoba lagi sendiri.
    try {
      await initAbsensiDatabase();
    } catch (err) {
      console.error('[ABSENSI] DB init error:', err.message);
    }
  }
};

// Middleware to ensure DB is initialized for API routes
app.use('/api', async (req, res, next) => {
  try {
    await initDb();
    next();
  } catch (err) {
    console.error('DB init error:', err);
    res.status(500).json({ success: false, message: 'Database error', error: err.message });
  }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/events', eventsRoutes);
app.use('/api/events', eventsAdminRoutes);
app.use('/api/gallery', galleryRoutes);
app.use('/api/registrations', registrationsRoutes);
app.use('/api/checkin', checkinRoutes);
app.use('/api/settings', settingsRoutes);
// Tampilan website (font, warna, section, halaman publik) + aset unggahan
app.use('/api/site', siteRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/email-prefixes', emailPrefixesRoutes);
// Konsumsi: sesi + daftar barcode + scan pengambilan oleh usher
app.use('/api/consumption', consumptionRoutes);
// Upload file form harus terpasang SEBELUM router '/api/forms' lain
// agar tidak tertangkap pola '/:slug'.
app.use('/api/forms/uploads', formUploadsRoutes);
app.use('/api/forms', formsAdminRoutes);
app.use('/api/forms', formsRoutes);

// Modul absensi (terpisah): tabel absensi_*, autentikasi JWT sendiri.
// Dipasang sebelum router wildcard mana pun agar tidak tertutup pola lain.
app.use('/api/absensi', absensiRoutes);

// Frontend statis (build Vite) — dipakai saat jalan sebagai satu container
// (Docker / AWS App Runner). Di Vercel folder ini tidak ada, jadi dilewati.
const frontendDist = process.env.FRONTEND_DIST
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend/dist');
if (process.env.SERVE_FRONTEND !== 'false' && fs.existsSync(path.join(frontendDist, 'index.html'))) {
  // Aset ber-hash (assets/*) aman di-cache lama; index.html selalu dicek ulang
  app.use('/assets', express.static(path.join(frontendDist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(frontendDist, { index: false, maxAge: '1h' }));
  // SPA fallback: semua GET non-API → index.html (React Router yang menangani)
  app.get(/^(?!\/api\/|\/health$).*/, (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
  console.log(`✅ Menyajikan frontend dari ${frontendDist}`);
}

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Endpoint not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({
    success: false,
    message: 'Server error',
    error: err.message
  });
});

export default app;
