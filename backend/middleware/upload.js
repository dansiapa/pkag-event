import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import sanitize from 'sanitize-filename';
import config from '../config.js';
import fs from 'fs';

// Ensure upload directories exist
const galleryDir = path.join(config.uploadPath, 'gallery');
const eventsDir = path.join(config.uploadPath, 'events');

[config.uploadPath, galleryDir, eventsDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Secure storage configuration
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const folder = req.uploadType === 'gallery' ? 'gallery' : 'events';
    cb(null, path.join(config.uploadPath, folder));
  },
  filename: function (req, file, cb) {
    // Generate secure random filename
    const ext = path.extname(file.originalname).toLowerCase();
    
    // Validate extension
    if (!config.allowedExtensions.includes(ext)) {
      return cb(new Error('Invalid file extension'));
    }
    
    // Use UUID for filename to prevent path traversal
    const filename = `${uuidv4()}${ext}`;
    cb(null, sanitize(filename));
  }
});

// Strict file filter
const fileFilter = (req, file, cb) => {
  // Check MIME type
  if (!config.allowedMimeTypes.includes(file.mimetype)) {
    return cb(new Error('Only JPEG, PNG and WebP images are allowed'), false);
  }
  
  // Check extension
  const ext = path.extname(file.originalname).toLowerCase();
  if (!config.allowedExtensions.includes(ext)) {
    return cb(new Error('Invalid file extension'), false);
  }
  
  // Additional: Check if extension matches MIME type
  const mimeToExt = {
    'image/jpeg': ['.jpg', '.jpeg'],
    'image/png': ['.png'],
    'image/webp': ['.webp']
  };
  
  if (!mimeToExt[file.mimetype]?.includes(ext)) {
    return cb(new Error('File extension does not match content type'), false);
  }
  
  cb(null, true);
};

// Create multer instance with security settings
const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: config.maxFileSize,
    files: 1, // Only 1 file at a time
    fields: 10, // Max 10 non-file fields
    fieldSize: 1024 * 100 // 100KB max field size
  }
});

// Middleware to set upload type
export function setUploadType(type) {
  return (req, res, next) => {
    req.uploadType = type;
    next();
  };
}

// Error handler for multer
export function handleUploadError(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: `File too large. Maximum size is ${config.maxFileSize / 1024 / 1024}MB`
      });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        success: false,
        message: 'Unexpected file field'
      });
    }
    return res.status(400).json({
      success: false,
      message: 'File upload error'
    });
  }
  
  if (err) {
    return res.status(400).json({
      success: false,
      message: err.message || 'File upload failed'
    });
  }
  
  next();
}

export default upload;
