import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';

import config from './config.js';
import { initDatabase } from './database/db.js';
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

// Health check - before everything
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    node: process.version,
    env: process.env.NODE_ENV || 'unknown'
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
