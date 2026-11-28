import { body, param, query } from 'express-validator';
import config from '../config.js';

export const validators = {
  // Auth validators
  login: [
    body('username')
      .trim()
      .notEmpty().withMessage('Username is required')
      .isLength({ max: 50 }).withMessage('Username too long')
      .matches(/^[a-zA-Z0-9_]+$/).withMessage('Invalid characters'),
    body('password')
      .notEmpty().withMessage('Password is required')
      .isLength({ min: 1, max: config.password.maxLength }).withMessage('Invalid password')
  ],
  
  // User validators
  createUser: [
    body('username')
      .trim()
      .notEmpty().withMessage('Username wajib diisi')
      .isLength({ min: 3, max: 50 }).withMessage('Username harus 3-50 karakter')
      .matches(/^[a-zA-Z0-9_]+$/).withMessage('Username hanya boleh huruf, angka, dan underscore (_)'),
    body('password')
      .notEmpty().withMessage('Password wajib diisi')
      .isLength({ min: config.password.minLength, max: config.password.maxLength })
      .withMessage(`Password minimal ${config.password.minLength} karakter`)
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
      .withMessage('Password harus mengandung huruf besar, huruf kecil, dan angka'),
    body('full_name')
      .trim()
      .notEmpty().withMessage('Nama lengkap wajib diisi')
      .isLength({ max: config.validation.maxNameLength })
      .withMessage(`Nama lengkap maksimal ${config.validation.maxNameLength} karakter`),
    body('email')
      .optional({ values: 'falsy' })
      .trim()
      .isEmail().withMessage('Format email tidak valid')
      .normalizeEmail(),
    body('role')
      .optional()
      .isIn(['admin', 'officer', 'usher']).withMessage('Role tidak valid (pilih Admin, Officer, atau Usher)')
  ],
  
  // Registration validators
  registration: [
    body('event_id')
      .notEmpty().withMessage('Event ID required')
      .isInt({ min: 1 }).withMessage('Invalid event ID'),
    body('full_name')
      .trim()
      .notEmpty().withMessage('Full name required')
      .isLength({ min: 2, max: config.validation.maxNameLength })
      .withMessage('Name must be 2-100 characters'),
    body('email')
      .trim()
      .notEmpty().withMessage('Email required')
      .isEmail().withMessage('Invalid email')
      .normalizeEmail(),
    body('phone')
      .trim()
      .notEmpty().withMessage('Nomor HP wajib diisi')
      .matches(/^[\d\s+()-]{10,20}$/).withMessage('Format nomor HP tidak valid'),
    body('organization')
      .optional()
      .trim()
      .isLength({ max: config.validation.maxNameLength }),
    body('notes')
      .optional()
      .trim()
      .isLength({ max: config.validation.maxTextLength }),
    body('ticket_count')
      .optional()
      // Batas maksimum TIDAK dikunci di sini: nilainya per-event
      // (events.max_ticket_per_person) dan divalidasi di route registrations
      // agar pesannya bisa menyebut batas EVENT yang spesifik.
      .isInt({ min: 1, max: 50 }).withMessage('Jumlah tiket tidak valid')
  ],
  
  // ID param
  idParam: [
    param('id').isInt({ min: 1 }).withMessage('Invalid ID')
  ],
  
  // Ticket code
  ticketCode: [
    param('code')
      .trim()
      .notEmpty().withMessage('Ticket code required')
      .matches(/^PKAG-[A-Z0-9]{12}$/).withMessage('Invalid ticket format')
  ],
  
  // Pagination
  pagination: [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 })
  ]
};
