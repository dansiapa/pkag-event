import rateLimit from 'express-rate-limit';
import config from '../config.js';

// General API rate limiter
export const generalLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  message: {
    success: false,
    message: 'Too many requests, please try again later',
    code: 'RATE_LIMIT_EXCEEDED'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Use X-Forwarded-For if behind proxy, otherwise use IP
    return req.ip || req.connection.remoteAddress;
  },
  skip: (req) => {
    // Skip rate limiting for health check
    return req.path === '/health';
  }
});

// Strict rate limiter for authentication
export const authLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.authMax,
  message: {
    success: false,
    message: 'Too many login attempts, please try again after 15 minutes',
    code: 'AUTH_RATE_LIMIT'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false
});

// Rate limiter untuk langkah MFA (verifikasi kode / kirim kode email).
// Terpisah dari authLimiter supaya satu login admin (login + verify) tidak
// menghabiskan kuota login. Hanya request GAGAL yang dihitung; brute force
// kode juga dibatasi per akun (5 salah → kunci 15 menit, lihat utils/mfa.js).
export const mfaLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: 20,
  message: {
    success: false,
    message: 'Terlalu banyak percobaan verifikasi. Coba lagi dalam 15 menit',
    code: 'MFA_RATE_LIMIT'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true
});

// Rate limiter for registration
export const registrationLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.registrationMax,
  message: {
    success: false,
    message: 'Too many registration attempts, please try again later',
    code: 'REGISTRATION_RATE_LIMIT'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Rate limiter for file uploads
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // 20 uploads per hour
  message: {
    success: false,
    message: 'Too many uploads, please try again later',
    code: 'UPLOAD_RATE_LIMIT'
  },
  standardHeaders: true,
  legacyHeaders: false
});
