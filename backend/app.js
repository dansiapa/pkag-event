import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';

import config from './config.js';
import { initDatabase } from './database/db.js';
import { generalLimiter } from './middleware/rateLimiter.js';
import { sanitizeAll } from './middleware/validator.js';

// Routes
import authRoutes from './routes/auth.js';
import eventsRoutes from './routes/events.js';
import eventsAdminRoutes from './routes/eventsAdmin.js';
import galleryRoutes from './routes/gallery.js';
import registrationsRoutes from './routes/registrations.js';
import checkinRoutes from './routes/checkin.js';
import settingsRoutes from './routes/settings.js';
import usersRoutes from './routes/users.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Database initialization promise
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
  contentSecurityPolicy: config.isProduction ? undefined : false
}));

// CORS configuration - allow dynamic origins
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc)
    if (!origin) return callback(null, true);
    
    // In development, allow all origins
    if (!config.isProduction) return callback(null, true);
    
    // In production, check allowed origins
    if (config.allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Body parsing with limits
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Cookie parser
app.use(cookieParser(config.cookieSecret));

// Rate limiting
app.use('/api/', generalLimiter);

// Global input sanitization
app.use(sanitizeAll);

// Static files (uploads)
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  maxAge: '1d',
  etag: true
}));

// Serve frontend static files (production)
const frontendPath = path.join(__dirname, '../frontend/dist');
app.use(express.static(frontendPath));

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

// SPA fallback - serve index.html for non-API routes
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ success: false, message: 'Endpoint not found' });
  }
  // Serve frontend for all other routes (SPA)
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ success: false, message: 'CORS error' });
  }
  
  res.status(500).json({
    success: false,
    message: config.isProduction ? 'Server error' : err.message
  });
});

// Start server only if not in Vercel
if (!process.env.VERCEL) {
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`🚀 PKAG Event API running on port ${config.port}`);
    console.log(`📁 Environment: ${config.nodeEnv}`);
  });
}

export default app;
