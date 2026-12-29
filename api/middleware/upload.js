import multer from 'multer';
import path from 'path';
import { randomUUID as uuidv4 } from 'crypto';
import config from '../config.js';

// Use memory storage for Vercel serverless (no persistent filesystem)
const storage = multer.memoryStorage();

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
  
  // Generate filename for the file object
  file.generatedFilename = `${uuidv4()}${ext}`;
  
  cb(null, true);
};

// Create multer instance with security settings
const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: config.maxFileSize,
    files: 1, // Only 1 file at a time
    fields: 20, // Max non-file fields (form event kirim 16 field; naikkan jika menambah field)
    fieldSize: 1024 * 100, // 100KB max field size
    // Anti-DoS (CVE-2026-5079 / CVE-2026-82333): form upload hanya memakai nama
    // field datar, jadi tolak nama ber-bracket yang dalam / indeks array besar.
    fieldNestingDepth: 1,
    fieldArrayIndexLimit: 20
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
        message: `Ukuran gambar terlalu besar. Maksimal ${Math.round(config.maxFileSize / 1024 / 1024)}MB. Coba pilih gambar lain atau perkecil ukurannya.`
      });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        success: false,
        message: 'Unexpected file field'
      });
    }
    if (err.code === 'LIMIT_FIELD_COUNT' || err.code === 'LIMIT_FIELD_VALUE') {
      return res.status(400).json({
        success: false,
        message: 'Data form terlalu banyak/terlalu panjang untuk dikirim. Periksa kembali isian form.'
      });
    }
    return res.status(400).json({
      success: false,
      message: `Gagal memproses upload (${err.code})`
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
