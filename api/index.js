import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

// Load env from backend folder
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../backend/.env') });

import config from '../backend/config.js';
import { initDatabase } from '../backend/database/db.js';
import { sanitizeAll } from '../backend/middleware/validator.js';

// Routes
import authRoutes from '../backend/routes/auth.js';
import eventsRoutes from '../backend/routes/events.js';
import eventsAdminRoutes from '../backend/routes/eventsAdmin.js';
import galleryRoutes from '../backend/routes/gallery.js';
import registrationsRoutes from '../backend/routes/registrations.js';
import checkinRoutes from '../backend/routes/checkin.js';
import settingsRoutes from '../backend/routes/settings.js';
import usersRoutes from '../backend/routes/users.js';

const app = express();

// Database initialization
let dbInitialized = false;
const initDb = async () => {
  if (!dbInitialized) {
    await initDatabase();
    dbInitialized = true;
  }
};

// Middleware to ensure DB is initialized
app.use(async (req, res, next) => {
  try {
    await initDb();
    next();
  } catch (err) {
    console.error('DB init error:', err);
    res.status(500).json({ success: false, message: 'Database error' });
  }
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

// Global input sanitization
app.use(sanitizeAll);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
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

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Endpoint not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  res.status(500).json({
    success: false,
    message: 'Server error'
  });
});

export default app;