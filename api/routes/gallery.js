import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';
import upload, { setUploadType, handleUploadError } from '../middleware/upload.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { uploadToCloudinary, deleteFromCloudinary, getPublicIdFromUrl } from '../utils/cloudinary.js';

const router = express.Router();

// GET /api/gallery - Public: Get all active gallery items
router.get('/', async (req, res) => {
  try {
    const items = await db.prepare(`
      SELECT id, title_id, title_en, description_id, description_en, 
             image_path, display_order, created_at
      FROM gallery 
      WHERE is_active = 1 
      ORDER BY display_order ASC, created_at DESC
    `).all();
    
    res.json({
      success: true,
      data: items
    });
  } catch (err) {
    console.error('Gallery fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/gallery/admin - Admin: Get all gallery items
router.get('/admin', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const items = await db.prepare(`
      SELECT * FROM gallery ORDER BY display_order ASC, created_at DESC
    `).all();
    
    res.json({
      success: true,
      data: items
    });
  } catch (err) {
    console.error('Gallery admin fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/gallery - Admin: Create gallery item
router.post('/',
  authenticateToken,
  requireAdmin,
  uploadLimiter,
  setUploadType('gallery'),
  upload.single('image'),
  handleUploadError,
  sanitizeAll,
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Image is required'
        });
      }
      
      // Upload to Cloudinary
      let cloudinaryResult;
      try {
        cloudinaryResult = await uploadToCloudinary(
          req.file.buffer,
          'pkag-event/gallery'
        );
      } catch (uploadError) {
        console.error('Cloudinary upload failed:', uploadError);
        return res.status(500).json({
          success: false,
          message: 'Failed to upload image to cloud storage'
        });
      }
      
      const { title_id, title_en, description_id, description_en, display_order } = req.body;
      const imagePath = cloudinaryResult.secure_url;
      
      const result = await db.prepare(`
        INSERT INTO gallery (title_id, title_en, description_id, description_en, image_path, display_order)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        title_id || null,
        title_en || null,
        description_id || null,
        description_en || null,
        imagePath,
        parseInt(display_order) || 0
      );
      
      res.status(201).json({
        success: true,
        message: 'Gallery item created',
        data: { id: result.lastInsertRowid, image_path: imagePath }
      });
    } catch (err) {
      console.error('Gallery create error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// PUT /api/gallery/:id - Admin: Update gallery item
router.put('/:id',
  authenticateToken,
  requireAdmin,
  validators.idParam,
  handleValidationErrors,
  sanitizeAll,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { title_id, title_en, description_id, description_en, display_order, is_active } = req.body;
      
      const existing = await db.prepare('SELECT * FROM gallery WHERE id = ?').get(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Gallery item not found' });
      }
      
      await db.prepare(`
        UPDATE gallery 
        SET title_id = ?, title_en = ?, description_id = ?, description_en = ?,
            display_order = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        title_id ?? existing.title_id,
        title_en ?? existing.title_en,
        description_id ?? existing.description_id,
        description_en ?? existing.description_en,
        display_order ?? existing.display_order,
        is_active ?? existing.is_active,
        id
      );
      
      res.json({ success: true, message: 'Gallery item updated' });
    } catch (err) {
      console.error('Gallery update error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// DELETE /api/gallery/:id - Admin: Delete gallery item
router.delete('/:id',
  authenticateToken,
  requireAdmin,
  validators.idParam,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { id } = req.params;
      
      const item = await db.prepare('SELECT image_path FROM gallery WHERE id = ?').get(id);
      if (!item) {
        return res.status(404).json({ success: false, message: 'Gallery item not found' });
      }
      
      // Delete image from Cloudinary
      const publicId = getPublicIdFromUrl(item.image_path);
      if (publicId) {
        try {
          await deleteFromCloudinary(publicId);
        } catch (deleteError) {
          console.warn('Failed to delete image from Cloudinary:', deleteError);
        }
      }
      
      await db.prepare('DELETE FROM gallery WHERE id = ?').run(id);
      
      res.json({ success: true, message: 'Gallery item deleted' });
    } catch (err) {
      console.error('Gallery delete error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

export default router;
