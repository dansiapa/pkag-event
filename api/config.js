import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Validate required environment variables (warning only for Vercel)
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.warn('⚠️ WARNING: JWT_SECRET should be set and at least 32 characters long');
}

const config = {
  // Server
  port: parseInt(process.env.PORT) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  
  // JWT
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',

  // Keamanan sesi:
  // - Sesi dianggap mati jika tidak ada aktivitas selama sessionIdleMinutes menit.
  // - buildId berubah setiap deploy (Vercel set VERCEL_GIT_COMMIT_SHA otomatis),
  //   sehingga semua sesi lama otomatis logout saat redeploy.
  sessionIdleMinutes: parseInt(process.env.SESSION_IDLE_MINUTES || '5', 10),
  buildId: process.env.BUILD_ID || process.env.VERCEL_GIT_COMMIT_SHA || '',
  
  // CORS
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173').split(','),
  
  // File upload (gambar dikompres di sisi klien, ini batas pengaman server)
  maxFileSize: Math.min(parseInt(process.env.MAX_FILE_SIZE) || 15 * 1024 * 1024, 25 * 1024 * 1024),
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
  uploadPath: path.join(__dirname, 'uploads'),
  
  // Upload file form -> Google Drive via jembatan Apps Script
  appsScriptUploadUrl: process.env.APPS_SCRIPT_UPLOAD_URL || '',
  appsScriptSecret: process.env.APPS_SCRIPT_SECRET || '',
  
  // Database
  dbPath: path.join(__dirname, 'database', 'pkag-event.db'),
  
  // Rate limiting
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
    authMax: parseInt(process.env.RATE_LIMIT_AUTH_MAX) || 5,
    registrationMax: parseInt(process.env.RATE_LIMIT_REGISTRATION_MAX) || 10
  },
  
  // Cookie
  cookieSecret: process.env.COOKIE_SECRET || crypto.randomBytes(32).toString('hex'),
  secureCookie: process.env.NODE_ENV === 'production',
  
  // Password
  password: {
    minLength: 8,
    maxLength: 128,
    saltRounds: 12
  },
  
  // Validation limits
  validation: {
    maxNameLength: 100,
    maxEmailLength: 254,
    maxPhoneLength: 20,
    maxTextLength: 1000,
    maxDescriptionLength: 5000
  }
};

export default config;
