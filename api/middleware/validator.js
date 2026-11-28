import { body, param, query, validationResult } from 'express-validator';
import xss from 'xss';
import config from '../config.js';

// XSS sanitization options
const xssOptions = {
  whiteList: {},
  stripIgnoreTag: true,
  stripIgnoreTagBody: ['script']
};

// Sanitize string input
export function sanitizeInput(input) {
  if (typeof input !== 'string') return input;
  return xss(input.trim(), xssOptions);
}

// Sanitize object recursively
export function sanitizeObject(obj) {
  if (typeof obj !== 'object' || obj === null) {
    return sanitizeInput(obj);
  }
  const sanitized = Array.isArray(obj) ? [] : {};
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      sanitized[key] = sanitizeObject(obj[key]);
    }
  }
  return sanitized;
}

// Middleware to sanitize all inputs (Express 5 compatible)
export function sanitizeAll(req, res, next) {
  // Sanitize body (writable)
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  
  // For Express 5, query and params are read-only getters
  // Store sanitized versions in separate properties
  if (req.query && typeof req.query === 'object') {
    req.sanitizedQuery = sanitizeObject({ ...req.query });
  }
  if (req.params && typeof req.params === 'object') {
    req.sanitizedParams = sanitizeObject({ ...req.params });
  }
  
  next();
}

// Validation error handler
export function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    // Satu error per field (yang pertama) agar pesan ringkas & tidak berulang.
    const seen = new Set();
    const list = errors.array().filter(err => {
      if (seen.has(err.path)) return false;
      seen.add(err.path);
      return true;
    }).map(err => ({ field: err.path, message: err.msg }));

    return res.status(400).json({
      success: false,
      // Pesan ringkasan yang langsung bisa ditampilkan di toast.
      message: `Data tidak valid: ${list.map(e => e.message).join('; ')}`,
      errors: list
    });
  }
  next();
}
