import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { sanitizeAll } from '../middleware/validator.js';
import { decodeHtml, decodeFormField } from '../utils/entities.js';
import { createViewUrl } from '../utils/uploadStorage.js';
import { deleteFromGcs, gcsBucket } from '../utils/gcs.js';

/** Nama objek GCS lampiran untuk respons-respons form (untuk dibersihkan). */
async function gcsObjectsOfForm(formId) {
  const rows = await db.prepare(`
    SELECT a.answer_file FROM form_answers a
    JOIN form_responses r ON r.id = a.response_id
    WHERE r.form_id = ? AND a.answer_file IS NOT NULL
  `).all(formId);
  const names = [];
  for (const row of rows) {
    try {
      const m = JSON.parse(row.answer_file);
      if (m?.storage === 'gcs' && typeof m.object === 'string') names.push(m.object);
    } catch { /* abaikan */ }
  }
  return names;
}

/** Hapus objek lampiran (best effort; kegagalan hanya dicatat). */
async function deleteGcsObjects(names) {
  for (const name of names) {
    try { await deleteFromGcs(name, gcsBucket('upload')); } catch (e) { console.warn('Gagal menghapus lampiran GCS:', name, e.message); }
  }
}

// Body ASLI (sebelum sanitasi XSS) — teks form disimpan apa adanya.
// React meng-escape output saat render, jadi tetap aman dari XSS.
const raw = (req) => req.rawBody || req.body || {};

const router = express.Router();

const generateSlug = (title) => {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
}

// Resolve kondisi sebuah field.
// `condition_field_id` yang dikirim frontend berisi INDEX field sumber (0-based) pada array
// `fields`, karena id database belum ada saat field baru dibuat. Index tersebut di-resolve ke
// id field asli hasil insert (`insertedIds`).
//
// Kondisi hanya valid bila menunjuk ke field SEBELUMNYA (num < index), sehingga referensi
// ke diri sendiri atau ke field setelahnya otomatis ditolak.
const VALID_OPERATORS = ['equals', 'not_equals', 'includes', 'not_includes', 'filled', 'not_filled'];
// Operator yang cukup mengecek ada/tidaknya jawaban — tidak butuh nilai pembanding.
const NO_VALUE_OPERATORS = ['filled', 'not_filled'];
const resolveCondition = (f, index, insertedIds) => {
  const raw = f.condition_field_id;
  if (raw === null || raw === undefined || raw === '') return null;
  const noValue = NO_VALUE_OPERATORS.includes(f.condition_operator);
  if (!noValue && (f.condition_value === null || f.condition_value === undefined || f.condition_value === '')) return null;

  const num = Number(raw);
  if (!Number.isInteger(num)) return null;

  // Field sumber harus SEBELUM field ini (tidak boleh diri sendiri / field setelahnya).
  if (num < 0 || num >= index) return null;

  // Nilai valid = index field sumber -> pakai id asli hasil insert
  const fieldId = insertedIds[num];
  if (!fieldId) return null;

  const operator = VALID_OPERATORS.includes(f.condition_operator) ? f.condition_operator : 'equals';
  const value = noValue
    ? ''
    : (Array.isArray(f.condition_value) ? f.condition_value.join(',') : String(f.condition_value));

  return { fieldId, operator, value };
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
    console.error('Form admin fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Bangun statement INSERT satu field (untuk batch simpan form)
const fieldInsertStmt = (formId, f, i) => ({
  sql: `INSERT INTO form_fields (form_id, field_type, label_id, label_en, placeholder_id, placeholder_en, options, is_required, display_order, condition_field_id, condition_operator, condition_value, validation_rules)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  args: [formId, f.field_type, f.label_id, f.label_en || f.label_id, f.placeholder_id || null, f.placeholder_en || null,
    f.options ? JSON.stringify(f.options) : null, f.is_required ? 1 : 0, i,
    null, null, null,
    f.field_type === 'file' ? JSON.stringify({ allowed: ['image', 'video', 'both'].includes(f.file_allowed) ? f.file_allowed : 'both', max_size_mb: Math.min(Math.max(parseInt(f.max_size_mb) || 20, 1), 30) }) : null],
});

// POST /api/forms - Admin: Create form
router.post('/', authenticateToken, requireAdmin, sanitizeAll, async (req, res) => {
  try {
    const { title_id, title_en, description_id, description_en, success_message_id, success_message_en, is_public, allow_multiple, start_date, end_date, fields } = raw(req);
    if (!title_id) return res.status(400).json({ success: false, message: 'Title is required' });
    
    const slug = generateSlug(title_id);
    const [formRes] = await db.batch([
      { sql: `INSERT INTO forms (slug, title_id, title_en, description_id, description_en, success_message_id, success_message_en, is_public, allow_multiple, start_date, end_date, created_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [slug, title_id, title_en || title_id, description_id || null, description_en || description_id || null,
          success_message_id || 'Terima kasih!', success_message_en || success_message_id || 'Thank you!',
          is_public !== false ? 1 : 0, allow_multiple ? 1 : 0, start_date || null, end_date || null, req.user.id] },
    ]);
    const formId = formRes.lastInsertRowid;
    
    if (fields && Array.isArray(fields) && fields.length) {
      // Batch 1: insert semua field sekaligus
      const results = await db.batch(fields.map((f, i) => fieldInsertStmt(formId, f, i)));
      const insertedIds = results.map(r => r.lastInsertRowid);
      
      // Batch 2: resolve kondisi (index field sumber -> id asli) sekaligus
      const updateStmts = [];
      fields.forEach((f, i) => {
        const cond = resolveCondition(f, i, insertedIds);
        if (cond) updateStmts.push({
          sql: 'UPDATE form_fields SET condition_field_id = ?, condition_operator = ?, condition_value = ? WHERE id = ?',
          args: [cond.fieldId, cond.operator, cond.value, insertedIds[i]],
        });
      });
      if (updateStmts.length) await db.batch(updateStmts);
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
    const { title_id, title_en, description_id, description_en, success_message_id, success_message_en, is_active, is_public, allow_multiple, start_date, end_date, fields } = raw(req);
    
    const existing = await db.prepare('SELECT * FROM forms WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Form not found' });

    // Nilai jadwal: bedakan "tidak dikirim" (pertahankan) dari "dikirim kosong"
    // (bersihkan scheduler). Tombol toggle aktif hanya mengirim is_active, jadi
    // start_date/end_date harus tetap dipertahankan saat field tidak ada di body.
    const body = raw(req);
    const schedStart = ('start_date' in body) ? (start_date || null) : existing.start_date;
    const schedEnd = ('end_date' in body) ? (end_date || null) : existing.end_date;

    await db.prepare(`
      UPDATE forms SET title_id=?, title_en=?, description_id=?, description_en=?, success_message_id=?, success_message_en=?, is_active=?, is_public=?, allow_multiple=?, start_date=?, end_date=?, updated_at=CURRENT_TIMESTAMP WHERE id=?
    `).run(title_id ?? existing.title_id, title_en || title_id || existing.title_en, description_id ?? existing.description_id, description_en || description_id || existing.description_en,
      success_message_id ?? existing.success_message_id, success_message_en || success_message_id || existing.success_message_en,
      is_active ?? existing.is_active, is_public ?? existing.is_public, allow_multiple ?? existing.allow_multiple,
      schedStart, schedEnd, id);
    
    if (fields && Array.isArray(fields) && fields.length) {
      // Batch 1: hapus field lama + insert semua field baru sekaligus
      const results = await db.batch([
        { sql: 'DELETE FROM form_fields WHERE form_id = ?', args: [id] },
        ...fields.map((f, i) => fieldInsertStmt(id, f, i)),
      ]);
      const insertedIds = results.slice(1).map(r => r.lastInsertRowid);
      
      // Batch 2: resolve kondisi (index field sumber -> id asli) sekaligus
      const updateStmts = [];
      fields.forEach((f, i) => {
        const cond = resolveCondition(f, i, insertedIds);
        if (cond) updateStmts.push({
          sql: 'UPDATE form_fields SET condition_field_id = ?, condition_operator = ?, condition_value = ? WHERE id = ?',
          args: [cond.fieldId, cond.operator, cond.value, insertedIds[i]],
        });
      });
      if (updateStmts.length) await db.batch(updateStmts);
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
    const gcsObjects = await gcsObjectsOfForm(id);
    await db.prepare('DELETE FROM forms WHERE id = ?').run(id);
    await deleteGcsObjects(gcsObjects);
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
    // SEMUA field jadi kolom (termasuk heading/paragraph), urut sesuai form.
    // Sertakan is_required & condition_field_id agar frontend bisa menyaring
    // respons yang field wajibnya kosong (dianggap tidak lengkap).
    const fields = (await db.prepare('SELECT id, label_id, label_en, field_type, is_required, condition_field_id FROM form_fields WHERE form_id = ? ORDER BY display_order').all(id))
      .map(f => ({ ...f, label_id: decodeHtml(f.label_id), label_en: decodeHtml(f.label_en) }));
    
    for (const r of responses) {
      const answers = await db.prepare('SELECT field_id, answer_text, answer_file FROM form_answers WHERE response_id = ?').all(r.id);
      r.answers = {};
      r.answer_files = {};
      answers.forEach(a => {
        // Decode agar teks seperti "5 &gt; 3" tampil sebagai "5 > 3"
        r.answers[a.field_id] = decodeHtml(a.answer_text);
        // Metadata file (JSON di answer_file) untuk field upload
        if (a.answer_file) {
          try {
            const fileMeta = JSON.parse(a.answer_file);
            if (fileMeta && typeof fileMeta.name === 'string') fileMeta.name = decodeHtml(fileMeta.name);
            // Lampiran GCS (privat): link lihat sementara dibuat saat ini juga.
            if (fileMeta?.storage === 'gcs' && typeof fileMeta.object === 'string') {
              try {
                fileMeta.view_link = createViewUrl({ kind: 'upload', name: fileMeta.object, fileName: fileMeta.name });
              } catch (e) {
                fileMeta.view_link = '';
                console.warn('Gagal membuat link lampiran GCS:', e.message);
              }
            }
            r.answer_files[a.field_id] = fileMeta;
          } catch { /* abaikan */ }
        }
      });
    }
    
    res.json({ success: true, data: { responses, fields } });
  } catch (err) {
    console.error('Form responses error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// DELETE /api/forms/:id/responses - Admin: kosongkan semua respons form
// (jawaban + metadata file ikut terhapus; form & pertanyaan tetap utuh)
router.delete('/:id/responses', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const form = await db.prepare('SELECT id FROM forms WHERE id = ?').get(id);
    if (!form) return res.status(404).json({ success: false, message: 'Form not found' });
    
    const gcsObjects = await gcsObjectsOfForm(id);
    // Batch: hapus jawaban dulu, lalu responsenya (sekali round-trip, atomik)
    const results = await db.batch([
      { sql: 'DELETE FROM form_answers WHERE response_id IN (SELECT id FROM form_responses WHERE form_id = ?)', args: [id] },
      { sql: 'DELETE FROM form_responses WHERE form_id = ?', args: [id] },
    ]);
    
    await deleteGcsObjects(gcsObjects);

    res.json({
      success: true,
      message: `Semua respons dikosongkan (${results[1].changes} respons dihapus)`,
      data: { deleted_responses: results[1].changes, deleted_answers: results[0].changes },
    });
  } catch (err) {
    console.error('Form responses clear error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
