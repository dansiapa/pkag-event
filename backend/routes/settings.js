import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';

const router = express.Router();

// GET /api/settings - Public: Get all settings
router.get('/', (req, res) => {
  try {
    const settings = db.prepare('SELECT * FROM settings').all();
    const result = {};
    settings.forEach(s => {
      result[s.key] = { id: s.value_id, en: s.value_en };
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
  (req, res) => {
    try {
      const updates = req.body;
      
      const updateStmt = db.prepare(`
        INSERT INTO settings (key, value_id, value_en, updated_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(key) DO UPDATE SET
          value_id = excluded.value_id,
          value_en = excluded.value_en,
          updated_at = CURRENT_TIMESTAMP
      `);
      
      db.transaction(() => {
        for (const [key, value] of Object.entries(updates)) {
          if (typeof value === 'object' && value !== null) {
            updateStmt.run(key, value.id || null, value.en || null);
          }
        }
      })();
      
      res.json({ success: true, message: 'Settings updated' });
    } catch (err) {
      console.error('Settings update error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

export default router;
