import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { sanitizeAll } from '../middleware/validator.js';

const router = express.Router();

const generateSlug = (title) => {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
};

// GET /api/forms - Admin: List all forms
router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const forms = await db.prepare(`
      SELECT f.*, 
        (SELECT COUNT(*) FROM form_responses WHERE form_id = f.id) as response_count,
        (SELECT COUNT(*) FROM form_fields WHERE form_id = f.id) as field_count
      FROM forms f ORDER BY f.created_at DESC
    `).all();
    res.json({ success: true, data: forms });
  } catch (err) {
    console.error('Forms list error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/forms/admin/:id - Admin: Get form with fields
router.get('/admin/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const form = await db.prepare('SELECT * FROM forms WHERE id = ?').get(id);
    if (!form) return res.status(404).json({ success: false, message: 'Form not found' });
    
    const fields = await db.prepare('SELECT * FROM form_fields WHERE form_id = ? ORDER BY display_order ASC').all(id);
    const parsedFields = fields.map(f => ({
      ...f,
      options: f.options ? JSON.parse(f.options) : null,
      validation_rules: f.validation_rules ? JSON.parse(f.validation_rules) : null
    }));
    
    res.json({ success: true, data: { ...form, fields: parsedFields } });
  } catch (err) {
    console.error('Form admin fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/forms - Admin: Create form
router.post('/', authenticateToken, requireAdmin, sanitizeAll, async (req, res) => {
  try {
    const { title_id, title_en, description_id, description_en, success_message_id, success_message_en, is_public, allow_multiple, start_date, end_date, fields } = req.body;
    if (!title_id) return res.status(400).json({ success: false, message: 'Title is required' });
    
    const slug = generateSlug(title_id);
    const result = await db.prepare(`
      INSERT INTO forms (slug, title_id, title_en, description_id, description_en, success_message_id, success_message_en, is_public, allow_multiple, start_date, end_date, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(slug, title_id, title_en || title_id, description_id || null, description_en || description_id || null,
      success_message_id || 'Terima kasih!', success_message_en || success_message_id || 'Thank you!',
      is_public !== false ? 1 : 0, allow_multiple ? 1 : 0, start_date || null, end_date || null, req.user.id);
    
    const formId = result.lastInsertRowid;
    
    if (fields && Array.isArray(fields)) {
      for (let i = 0; i < fields.length; i++) {
        const f = fields[i];
        await db.prepare(`
          INSERT INTO form_fields (form_id, field_type, label_id, label_en, placeholder_id, placeholder_en, options, is_required, display_order, condition_field_id, condition_operator, condition_value)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(formId, f.field_type, f.label_id, f.label_en || f.label_id, f.placeholder_id || null, f.placeholder_en || null,
          f.options ? JSON.stringify(f.options) : null, f.is_required ? 1 : 0, i,
          f.condition_field_id || null, f.condition_operator || null, f.condition_value || null);
      }
    }
    
    res.status(201).json({ success: true, message: 'Form created', data: { id: formId, slug } });
  } catch (err) {
    console.error('Form create error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// PUT /api/forms/:id - Admin: Update form
router.put('/:id', authenticateToken, requireAdmin, sanitizeAll, async (req, res) => {
  try {
    const { id } = req.params;
    const { title_id, title_en, description_id, description_en, success_message_id, success_message_en, is_active, is_public, allow_multiple, start_date, end_date, fields } = req.body;
    
    const existing = await db.prepare('SELECT * FROM forms WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Form not found' });
    
    await db.prepare(`
      UPDATE forms SET title_id=?, title_en=?, description_id=?, description_en=?, success_message_id=?, success_message_en=?, is_active=?, is_public=?, allow_multiple=?, start_date=?, end_date=?, updated_at=CURRENT_TIMESTAMP WHERE id=?
    `).run(title_id ?? existing.title_id, title_en || title_id || existing.title_en, description_id ?? existing.description_id, description_en || description_id || existing.description_en,
      success_message_id ?? existing.success_message_id, success_message_en || success_message_id || existing.success_message_en,
      is_active ?? existing.is_active, is_public ?? existing.is_public, allow_multiple ?? existing.allow_multiple,
      start_date ?? existing.start_date, end_date ?? existing.end_date, id);
    
    if (fields && Array.isArray(fields)) {
      await db.prepare('DELETE FROM form_fields WHERE form_id = ?').run(id);
      for (let i = 0; i < fields.length; i++) {
        const f = fields[i];
        await db.prepare(`
          INSERT INTO form_fields (form_id, field_type, label_id, label_en, placeholder_id, placeholder_en, options, is_required, display_order, condition_field_id, condition_operator, condition_value)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, f.field_type, f.label_id, f.label_en || f.label_id, f.placeholder_id || null, f.placeholder_en || null,
          f.options ? JSON.stringify(f.options) : null, f.is_required ? 1 : 0, i,
          f.condition_field_id || null, f.condition_operator || null, f.condition_value || null);
      }
    }
    res.json({ success: true, message: 'Form updated' });
  } catch (err) {
    console.error('Form update error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// DELETE /api/forms/:id
router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const form = await db.prepare('SELECT id FROM forms WHERE id = ?').get(id);
    if (!form) return res.status(404).json({ success: false, message: 'Form not found' });
    await db.prepare('DELETE FROM forms WHERE id = ?').run(id);
    res.json({ success: true, message: 'Form deleted' });
  } catch (err) {
    console.error('Form delete error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/forms/:id/responses
router.get('/:id/responses', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const responses = await db.prepare('SELECT * FROM form_responses WHERE form_id = ? ORDER BY submitted_at DESC').all(id);
    const fields = await db.prepare('SELECT id, label_id, label_en, field_type FROM form_fields WHERE form_id = ? ORDER BY display_order').all(id);
    
    for (const r of responses) {
      const answers = await db.prepare('SELECT field_id, answer_text FROM form_answers WHERE response_id = ?').all(r.id);
      r.answers = {};
      answers.forEach(a => { r.answers[a.field_id] = a.answer_text; });
    }
    
    res.json({ success: true, data: { responses, fields } });
  } catch (err) {
    console.error('Form responses error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
