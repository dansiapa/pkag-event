import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';

const router = express.Router();

// GET /api/settings - Public: Get all settings
router.get('/', async (req, res) => {
  try {
    const settings = await db.prepare('SELECT * FROM settings').all();
    const result = {};
    settings.forEach(s => {
      // For theme, return as simple string
      if (s.key === 'theme') {
        result[s.key] = s.value_id || 'default';
      } else {
        result[s.key] = { id: s.value_id, en: s.value_en };
      }
    });
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('Settings fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// PUT /api/settings - Admin: Update settings
router.put('/',
  authenticateToken,
  requireAdmin,
  sanitizeAll,
  async (req, res) => {
    try {
      const updates = req.body;
      
      for (const [key, value] of Object.entries(updates)) {
        // Dukung dua bentuk nilai:
        // 1) object { id, en } untuk setting multilingual
        // 2) string langsung (mis. theme)
        if (typeof value === 'object' && value !== null) {
          await db.prepare(`
            INSERT INTO settings (key, value_id, value_en, updated_at)
            VALUES (?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(key) DO UPDATE SET
              value_id = excluded.value_id,
              value_en = excluded.value_en,
              updated_at = CURRENT_TIMESTAMP
          `).run(key, value.id || null, value.en || null);
        } else if (typeof value === 'string') {
          await db.prepare(`
            INSERT INTO settings (key, value_id, value_en, updated_at)
            VALUES (?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(key) DO UPDATE SET
              value_id = excluded.value_id,
              updated_at = CURRENT_TIMESTAMP
          `).run(key, value, value);
        }
      }
      
      res.json({ success: true, message: 'Settings updated' });
    } catch (err) {
      console.error('Settings update error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

export default router;
