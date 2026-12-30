import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { sanitizeAll } from '../middleware/validator.js';
import { decodeHtml, decodeFormField } from '../utils/entities.js';
import { isFormObject } from './formUploads.js';

// Body ASLI (sebelum sanitasi XSS) — jawaban pengguna disimpan apa adanya
// (mis. ">500" atau "<500" tidak diubah/dihapus). React meng-escape output
// saat render, jadi tetap aman dari XSS.
const raw = (req) => req.rawBody || req.body || {};

const router = express.Router();

// Helper: Generate slug from title
const generateSlug = (title) => {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
};

// GET /api/forms/:slug - Public: Get form by slug
router.get('/:slug', async (req, res) => {
  try {
    const { slug } = req.params;
    const form = await db.prepare(`
      SELECT * FROM forms WHERE slug = ? AND is_active = 1 AND is_public = 1
    `).get(slug);
    
    if (!form) {
      return res.status(404).json({ success: false, message: 'Form not found' });
    }
    
    const now = new Date();
    if (form.start_date && new Date(form.start_date) > now) {
      return res.status(403).json({ success: false, message: 'Form not yet open' });
    }
    if (form.end_date && new Date(form.end_date) < now) {
      return res.status(403).json({ success: false, message: 'Form has closed' });
    }
    
  const fields = await db.prepare('SELECT * FROM form_fields WHERE form_id = ? ORDER BY display_order ASC').all(form.id);
  
  const parsedFields = fields.map(decodeFormField);
  
  res.json({ success: true, data: {
    ...form,
    title_id: decodeHtml(form.title_id),
    title_en: decodeHtml(form.title_en),
    description_id: decodeHtml(form.description_id),
    description_en: decodeHtml(form.description_en),
    success_message_id: decodeHtml(form.success_message_id),
    success_message_en: decodeHtml(form.success_message_en),
    fields: parsedFields,
  } });
  } catch (err) {
    console.error('Form fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/forms/:slug/submit - Public: Submit form
router.post('/:slug/submit', sanitizeAll, async (req, res) => {
  try {
    const { slug } = req.params;
    const { answers, respondent_email, respondent_name } = raw(req);
    
    const form = await db.prepare(`
      SELECT * FROM forms WHERE slug = ? AND is_active = 1 AND is_public = 1
    `).get(slug);
    
    if (!form) {
      return res.status(404).json({ success: false, message: 'Form not found' });
    }
    
    const now = new Date();
    if (form.start_date && new Date(form.start_date) > now) {
      return res.status(403).json({ success: false, message: 'Form not yet open' });
    }
    if (form.end_date && new Date(form.end_date) < now) {
      return res.status(403).json({ success: false, message: 'Form has closed' });
    }
    
    if (!form.allow_multiple && respondent_email) {
      const existing = await db.prepare(`
        SELECT id FROM form_responses WHERE form_id = ? AND respondent_email = ?
      `).get(form.id, respondent_email);
      if (existing) {
        return res.status(400).json({ success: false, message: 'You have already submitted this form' });
      }
    }
    
    const fields = await db.prepare('SELECT * FROM form_fields WHERE form_id = ? ORDER BY display_order ASC').all(form.id);
    
    // Resolusi logika kondisional: field yang tersembunyi tidak boleh divalidasi required
    // maupun disimpan, karena di sisi klien field tersebut tidak dirender.
    // Pertanyaan yang berada di dalam section bersyarat mewarisi syarat dari heading
    // section terdekat di atasnya (mendukung data lama yang belum menyimpan warisan).
    const isFieldVisible = (field) => {
      const idx = fields.findIndex(f => String(f.id) === String(field.id));
      let inherited = null;
      for (let i = idx - 1; i >= 0; i--) {
        const f = fields[i];
        if (f.field_type === 'heading' || f.field_type === 'paragraph') { inherited = f; break; }
      }

      const condId = (field.condition_field_id === null || field.condition_field_id === undefined || field.condition_field_id === '')
        ? (inherited ? inherited.condition_field_id : null)
        : field.condition_field_id;
      if (condId === null || condId === undefined || condId === '') return true;

      const operator = field.condition_operator || (inherited ? inherited.condition_operator : null) || 'equals';
      // 'filled' / 'not_filled' hanya cek ada/tidaknya jawaban, tanpa nilai pembanding.
      const noValue = operator === 'filled' || operator === 'not_filled';

      const expected = (field.condition_value === null || field.condition_value === undefined || field.condition_value === '')
        ? (inherited ? inherited.condition_value : '')
        : field.condition_value;
      if (!noValue && (expected === null || expected === undefined || expected === '')) return true;

      let source = fields.find(f => String(f.id) === String(condId));
      if (!source) source = fields[Number(condId)];
      if (!source) return true;

      const raw = answers?.[source.id];
      const asArray = Array.isArray(raw)
        ? raw.map(String)
        : (raw === undefined || raw === null || raw === '' ? [] : [String(raw)]);
      const exp = String(expected ?? '').trim().toLowerCase();
      const norm = asArray.map(v => v.trim().toLowerCase());
      const isFilled = norm.some(v => v !== '');

      switch (operator) {
        case 'filled': return isFilled;
        case 'not_filled': return !isFilled;
        case 'not_equals': return !norm.includes(exp);
        case 'includes': return norm.some(v => v.includes(exp));
        case 'not_includes': return !norm.some(v => v.includes(exp));
        case 'equals':
        default: return norm.includes(exp);
      }
    };
    
    const visibleFields = fields.filter(isFieldVisible);
    const visibleIds = new Set(visibleFields.map(f => String(f.id)));
    
    for (const field of visibleFields) {
      if (field.is_required && field.field_type !== 'heading' && field.field_type !== 'paragraph') {
        const answer = answers?.[field.id];
        if (!answer || (typeof answer === 'string' && !answer.trim()) || (Array.isArray(answer) && answer.length === 0)) {
          return res.status(400).json({ success: false, message: `Field "${decodeHtml(field.label_id)}" is required` });
        }
      }
    }
    
    // Lampiran GCS: hanya objek milik form ini, dan hanya field yang dikenal
    // yang disimpan. Divalidasi SEBELUM menyimpan respons (tanpa sisa data).
    const fileMetaFor = (answer) => {
      if (typeof answer !== 'object' || answer === null) return null;
      if (answer.storage === 'gcs') {
        return {
          storage: 'gcs',
          object: answer.object,
          name: String(answer.name || 'file').slice(0, 200),
          mime_type: String(answer.mime_type || '').slice(0, 100),
          size: Math.max(0, Number(answer.size) || 0),
        };
      }
      return answer.drive_file_id ? answer : null;
    };
    for (const field of visibleFields) {
      const answer = answers?.[field.id];
      if (field.field_type === 'file' && answer?.storage === 'gcs' && !isFormObject(answer.object, form.slug)) {
        return res.status(400).json({ success: false, message: 'Lampiran file tidak valid. Unggah ulang file-nya.' });
      }
    }

    const responseResult = await db.prepare(`
      INSERT INTO form_responses (form_id, respondent_email, respondent_name) VALUES (?, ?, ?)
    `).run(form.id, respondent_email || null, respondent_name || null);
    
    const responseId = responseResult.lastInsertRowid;
    
    for (const field of fields) {
      if (field.field_type === 'heading' || field.field_type === 'paragraph') continue;
      // Field tersembunyi (kondisi tidak terpenuhi) tidak disimpan
      if (!visibleIds.has(String(field.id))) continue;
      const answer = answers?.[field.id];
      if (answer !== undefined && answer !== null) {
        // Field upload: metadata file (hasil verifikasi /complete) disimpan
        // ke kolom answer_file; nama file sebagai ringkasan di answer_text.
        if (field.field_type === 'file') {
          const meta = fileMetaFor(answer);
          if (meta) {
            await db.prepare('INSERT INTO form_answers (response_id, field_id, answer_text, answer_file) VALUES (?, ?, ?, ?)')
              .run(responseId, field.id, String(meta.name || 'file'), JSON.stringify(meta));
          }
          continue;
        }
        const answerText = typeof answer === 'object' ? JSON.stringify(answer) : String(answer);
        await db.prepare('INSERT INTO form_answers (response_id, field_id, answer_text) VALUES (?, ?, ?)').run(responseId, field.id, answerText);
      }
    }
    
    res.status(201).json({ success: true, message: form.success_message_id || 'Form submitted successfully', data: { response_id: responseId } });
  } catch (err) {
    console.error('Form submit error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
