import { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { PlusIcon, EditIcon, TrashIcon, EyeIcon, FileTextIcon, CopyIcon, BarChartIcon, DownloadIcon, SearchIcon, PowerIcon } from '../../components/icons';
import { Card, Button, Modal, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

const fieldTypes = [
  { value: 'text', label: 'Text' }, { value: 'textarea', label: 'Text Area' },
  { value: 'email', label: 'Email' }, { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' }, { value: 'select', label: 'Dropdown' },
  { value: 'radio', label: 'Radio' }, { value: 'checkbox', label: 'Checkbox' },
  { value: 'rating', label: 'Rating' }, { value: 'heading', label: 'Heading' },
  { value: 'file', label: 'Upload File (Foto/Video)' },
];

// Tipe field yang bisa menerima jawaban (dipakai sebagai sumber kondisi / section)
const ANSWERABLE_TYPES = ['text', 'textarea', 'email', 'phone', 'number', 'date', 'select', 'radio', 'checkbox', 'rating'];

const operators = [
  { value: 'equals', label: 'sama dengan (equals)' },
  { value: 'not_equals', label: 'tidak sama dengan (not equals)' },
  { value: 'includes', label: 'mengandung (includes)' },
  { value: 'not_includes', label: 'tidak mengandung (not includes)' },
];

const emptyForm = { title_id: '', description_id: '', is_public: true, allow_multiple: false, fields: [], sections: [] };
const emptyField = { field_type: 'text', label_id: '', options: [], is_required: false, file_allowed: 'both', max_size_mb: 20 };
const emptySection = { title_id: '', description_id: '', condition_field_id: null, condition_operator: 'equals', condition_value: '', fields: [] };

const isAnswerable = (f) => ANSWERABLE_TYPES.includes(f.field_type);

/**
 * Normalisasi data form dari API (fields datar) menjadi struktur sections.
 * Field bertipe `heading` diperlakukan sebagai penanda awal section baru.
 *
 * `condition_field_id` dari API berisi id database. Di UI kita memakai key
 * "sIdx:fIdx" (index section : index pertanyaan) agar stabil saat pertanyaan
 * disusun ulang / dihapus sebelum disimpan. Konversinya dilakukan di sini.
 */
const buildSections = (fields = []) => {
  const sections = [];
  const idToKey = new Map(); // id database field -> "sIdx:fIdx"
  let current = null;
  let currentSectionIdx = -1;

  fields.forEach(f => {
    if (f.field_type === 'heading') {
      current = {
        title_id: f.label_id || '',
        description_id: f.placeholder_id || '',
        condition_field_id: null, // di-resolve di pass kedua
        condition_operator: f.condition_operator || 'equals',
        condition_value: f.condition_value || '',
        _rawConditionId: f.condition_field_id,
        fields: [],
      };
      sections.push(current);
      currentSectionIdx = sections.length - 1;
    } else {
      if (!current) {
        current = { ...emptySection, fields: [] };
        sections.push(current);
        currentSectionIdx = sections.length - 1;
      }
      idToKey.set(String(f.id), `${currentSectionIdx}:${current.fields.length}`);
      // Field anak menyimpan syarat section-nya (warisan). Di builder, syarat itu
      // ditampilkan di level section, bukan per pertanyaan.
      current.fields.push({
        field_type: f.field_type,
        label_id: f.label_id || '',
        options: f.options || [],
        is_required: !!f.is_required,
        // Aturan field upload (foto/video & ukuran maks) disimpan di validation_rules
        ...(f.field_type === 'file' ? {
          file_allowed: f.validation_rules?.allowed || 'both',
          max_size_mb: f.validation_rules?.max_size_mb || 20,
        } : {}),
      });
    }
  });

  // Pass kedua: ubah id database -> key "sIdx:fIdx"
  sections.forEach(sec => {
    const raw = sec._rawConditionId;
    delete sec._rawConditionId;
    if (raw === null || raw === undefined || raw === '') return;
    const key = idToKey.get(String(raw));
    // Bila tidak ketemu (mis. field sumber sudah dihapus), biarkan kosong agar user memilih ulang
    sec.condition_field_id = key || null;
  });

  return sections;
};

/**
 * Flatten sections kembali menjadi array fields untuk dikirim ke API.
 * Setiap section menjadi satu field bertipe `heading` (membawa kondisi section),
 * diikuti field-field pertanyaannya. `condition_field_id` masih berupa index global
 * field pada array hasil flatten â€” backend akan resolve index -> id database.
 */
const flattenSections = (sections = []) => {
  const out = [];
  const indexOfSource = new Map(); // key "sIdx:fIdx" -> index global
  sections.forEach((sec, sIdx) => {
    const condSourceKey = (sec.condition_field_id === null || sec.condition_field_id === undefined) ? null : String(sec.condition_field_id);
    const condIndex = condSourceKey !== null ? (indexOfSource.get(condSourceKey) ?? null) : null;
    out.push({
      field_type: 'heading',
      label_id: (sec.title_id || '').trim() || `Section ${sIdx + 1}`,
      label_en: (sec.title_id || '').trim() || `Section ${sIdx + 1}`,
      placeholder_id: sec.description_id || null,
      placeholder_en: sec.description_id || null,
      options: null,
      is_required: false,
      condition_field_id: condIndex,
      condition_operator: sec.condition_operator || 'equals',
      condition_value: sec.condition_value || '',
    });
    sec.fields.forEach((f, fIdx) => {
      indexOfSource.set(`${sIdx}:${fIdx}`, out.length);
      // Pertanyaan mewarisi syarat section-nya, sehingga seluruh isi section
      // ikut tersembunyi/muncul bersama heading-nya.
      out.push({
        ...f,
        label_id: (f.label_id || '').trim(),
        label_en: f.label_en || (f.label_id || '').trim(),
        condition_field_id: condIndex,
        condition_operator: condIndex !== null ? (sec.condition_operator || 'equals') : null,
        condition_value: condIndex !== null ? (sec.condition_value || '') : null,
      });
    });
  });
  return out;
};

export default function AdminForms() {
  const { isAdmin } = useOutletContext() || {};
  const [forms, setForms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [toggling, setToggling] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [showResponses, setShowResponses] = useState(null);
  const [responses, setResponses] = useState({ responses: [], fields: [] });
  const [clearing, setClearing] = useState(false);
  const [editingForm, setEditingForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const fetchForms = () => api.get('/forms').then(r => setForms(r.data.data || [])).catch(() => toast.error('Gagal memuat')).finally(() => setLoading(false));
  useEffect(() => { fetchForms(); }, []);

  const handleEdit = async (f) => {
    const res = await api.get(`/forms/admin/${f.id}`);
    const data = res.data.data;
    setForm({ ...data, sections: buildSections(data.fields || []) });
    setEditingForm(f); setShowModal(true);
  };

  const handleViewResponses = async (f) => {
    const res = await api.get(`/forms/${f.id}/responses`);
    setResponses(res.data.data); setShowResponses(f);
  };

  // Kosongkan semua respons form (dengan konfirmasi ketat)
  const handleClearResponses = async () => {
    const f = showResponses;
    if (!f) return;
    const total = responses.responses.length;
    if (total === 0) { toast.info('Tidak ada respons untuk dikosongkan'); return; }
    if (!confirm(`Kosongkan SEMUA respons form "${f.title_id}"?\n\nTotal: ${total} respons.\nSemua jawaban akan dihapus PERMANEN dan tidak bisa dibatalkan!`)) return;
    setClearing(true);
    try {
      const res = await api.delete(`/forms/${f.id}/responses`);
      toast.success(res.data.message || 'Semua respons dikosongkan');
      const fresh = await api.get(`/forms/${f.id}/responses`);
      setResponses(fresh.data.data);
      fetchForms();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengosongkan respons');
    } finally {
      setClearing(false);
    }
  };

  // ---- Section helpers ----
  const addSection = () => setForm(p => ({ ...p, sections: [...(p.sections || []), { ...emptySection, fields: [] }] }));
  const updateSection = (sIdx, key, value) => setForm(p => {
    const sections = [...(p.sections || [])];
    sections[sIdx] = { ...sections[sIdx], [key]: value };
    return { ...p, sections };
  });
  const removeSection = (sIdx) => setForm(p => ({ ...p, sections: (p.sections || []).filter((_, x) => x !== sIdx) }));

  // ---- Field helpers (di dalam section) ----
  const addField = (sIdx) => setForm(p => {
    const sections = [...(p.sections || [])];
    sections[sIdx] = { ...sections[sIdx], fields: [...sections[sIdx].fields, { ...emptyField }] };
    return { ...p, sections };
  });
  const updateField = (sIdx, fIdx, key, value) => setForm(p => {
    const sections = [...(p.sections || [])];
    const fields = [...sections[sIdx].fields];
    fields[fIdx] = { ...fields[fIdx], [key]: value };
    sections[sIdx] = { ...sections[sIdx], fields };
    return { ...p, sections };
  });
  const removeField = (sIdx, fIdx) => setForm(p => {
    const sections = [...(p.sections || [])];
    sections[sIdx] = { ...sections[sIdx], fields: sections[sIdx].fields.filter((_, x) => x !== fIdx) };
    return { ...p, sections };
  });

  /**
   * Tambah section baru yang dibuka berdasarkan jawaban sebuah pertanyaan.
   * `sourceKey` berbentuk "sIdx:fIdx" (pertanyaan sumber).
   */
  const addDependentSection = (sourceKey) => setForm(p => {
    const sections = [...(p.sections || [])];
    const [sIdx, fIdx] = String(sourceKey).split(':').map(Number);
    const src = sections[sIdx]?.fields?.[fIdx];
    if (!src) return p;
    const next = {
      ...emptySection,
      title_id: '',
      condition_field_id: sourceKey,
      condition_operator: 'equals',
      condition_value: (src.options && src.options[0]) || '',
      fields: [],
    };
    // Letakkan tepat setelah section sumber agar alur logis
    const insertAt = sIdx + 1;
    sections.splice(insertAt, 0, next);
    return { ...p, sections };
  });

  /** Daftar pertanyaan (lintas section) yang bisa dijadikan syarat, sebelum section tertentu. */
  const getSourceQuestions = (beforeSectionIdx) => {
    const out = [];
    (form.sections || []).forEach((sec, sIdx) => {
      if (sIdx >= beforeSectionIdx) return;
      sec.fields.forEach((f, fIdx) => {
        if (isAnswerable(f)) out.push({ key: `${sIdx}:${fIdx}`, field: f, sectionIdx: sIdx, label: `${sec.title_id || `Section ${sIdx + 1}`} â€º ${f.label_id || `Pertanyaan #${fIdx + 1}`}` });
      });
    });
    return out;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title_id) { toast.error('Judul wajib diisi'); return; }
    const sections = form.sections || [];
    if (sections.length === 0) { toast.error('Minimal buat 1 section dulu'); return; }
    const noTitle = sections.findIndex(s => !s.title_id || !s.title_id.trim());
    if (noTitle !== -1) { toast.error(`Judul Section #${noTitle + 1} wajib diisi`); return; }

    // Validasi: semua section (kecuali section pertama) harus punya syarat lengkap
    for (let s = 1; s < sections.length; s++) {
      const sec = sections[s];
      const hasCond = sec.condition_field_id !== null && sec.condition_field_id !== undefined && sec.condition_field_id !== '';
      if (!hasCond) { toast.error(`Section "${sec.title_id}" belum punya syarat pembuka. Pilih pertanyaan pemicunya.`); return; }
      if (sec.condition_value === '' || sec.condition_value === null || sec.condition_value === undefined) {
        toast.error(`Nilai syarat untuk Section "${sec.title_id}" belum diisi`); return;
      }
    }

    const emptyFieldLoc = (() => {
      for (let s = 0; s < sections.length; s++) {
        const idx = sections[s].fields.findIndex(f => !f.label_id || !f.label_id.trim());
        if (idx !== -1) return { s, idx };
      }
      return null;
    })();
    if (emptyFieldLoc) { toast.error(`Label pertanyaan #${emptyFieldLoc.idx + 1} di Section "${sections[emptyFieldLoc.s].title_id}" wajib diisi`); return; }

    setSaving(true);
    const cleaned = {
      ...form,
      title_en: form.title_en || form.title_id,
      success_message_en: form.success_message_en || form.success_message_id,
      fields: flattenSections(sections),
    };
    try {
      editingForm ? await api.put(`/forms/${editingForm.id}`, cleaned) : await api.post('/forms', cleaned);
      toast.success('Berhasil'); setShowModal(false); setForm(emptyForm); setEditingForm(null); fetchForms();
    } catch (err) { toast.error(err.response?.data?.message || err.response?.data?.errors?.[0]?.message || 'Gagal menyimpan form'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (f) => {
    // Konfirmasi ketik nama form — mencegah hapus salah klik
    const answer = prompt(`Hapus form "${f.title_id}" PERMANEN?\n\nSemua pertanyaan & respons ikut terhapus (file di Drive tidak ikut terhapus).\n\nKetik HAPUS untuk konfirmasi:`);
    if (answer !== 'HAPUS') { if (answer !== null) toast.error('Konfirmasi tidak cocok — form tidak dihapus'); return; }
    setDeleting(f.id);
    try {
      await api.delete(`/forms/${f.id}`);
      toast.success('Form dihapus permanen');
      fetchForms();
    } catch (err) { toast.error(err.response?.data?.message || 'Gagal menghapus'); }
    finally { setDeleting(null); }
  };

  // Toggle aktif/nonaktif form
  const handleToggleActive = async (f) => {
    setToggling(f.id);
    try {
      await api.put(`/forms/${f.id}`, { is_active: !f.is_active });
      toast.success(`Form ${f.is_active ? 'dinonaktifkan' : 'diaktifkan'}`);
      fetchForms();
    } catch (err) { toast.error(err.response?.data?.message || 'Gagal mengubah status'); }
    finally { setToggling(null); }
  };

  const copyLink = (slug) => { navigator.clipboard.writeText(`${window.location.origin}/form/${slug}`); toast.success('Link disalin'); };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div className="animate-in">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Dynamic Forms</h1>
        {isAdmin && (
          <Button onClick={() => { setForm(emptyForm); setEditingForm(null); setShowModal(true); }}><PlusIcon className="w-4 h-4 mr-2" />Buat Form</Button>
        )}
      </div>

      {forms.length === 0 ? (
        <Card className="p-12 text-center text-gray-500"><FileTextIcon className="w-12 h-12 mx-auto mb-4 opacity-50" /><p>Belum ada form.</p></Card>
      ) : (
        <div className="grid gap-4">{forms.map(f => (
          <Card key={f.id} className="p-4 flex items-center justify-between">
            <div><h3 className="font-semibold flex items-center gap-2">
                {f.title_id}
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${f.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'}`}>
                  {f.is_active ? 'AKTIF' : 'NONAKTIF'}
                </span>
              </h3><p className="text-sm text-gray-500">{f.field_count} fields Â· {f.response_count} responses</p></div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => copyLink(f.slug)}><CopyIcon className="w-4 h-4" /></Button>
              <Button variant="secondary" size="sm" onClick={() => handleViewResponses(f)}><BarChartIcon className="w-4 h-4" /></Button>
              <Button variant="secondary" size="sm" onClick={() => window.open(`/form/${f.slug}`, '_blank')}><EyeIcon className="w-4 h-4" /></Button>
              {isAdmin && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => handleEdit(f)}><EditIcon className="w-4 h-4" /></Button>
                  <Button
                    variant={f.is_active ? 'success' : 'secondary'}
                    size="sm"
                    onClick={() => handleToggleActive(f)}
                    loading={toggling === f.id}
                    title={f.is_active ? 'Nonaktifkan form (tutup pendaftaran)' : 'Aktifkan form (buka pendaftaran)'}
                  >
                    <PowerIcon className="w-4 h-4" />
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => handleDelete(f)} loading={deleting === f.id} title="Hapus form permanen"><TrashIcon className="w-4 h-4" /></Button>
                </>
              )}
            </div>
          </Card>
        ))}</div>
      )}

      <FormModal
        show={showModal}
        onClose={() => setShowModal(false)}
        form={form}
        setForm={setForm}
        onSubmit={handleSubmit}
        saving={saving}
        editing={!!editingForm}
        fieldTypes={fieldTypes}
        addSection={addSection}
        updateSection={updateSection}
        removeSection={removeSection}
        addField={addField}
        updateField={updateField}
        removeField={removeField}
        addDependentSection={addDependentSection}
        getSourceQuestions={getSourceQuestions}
      />
      <ResponsesModal show={!!showResponses} onClose={() => setShowResponses(null)} title={showResponses?.title_id} responses={responses} onClear={handleClearResponses} clearing={clearing} />
    </div>
  );
}

function FormModal({ show, onClose, form, setForm, onSubmit, saving, editing, fieldTypes, addSection, updateSection, removeSection, addField, updateField, removeField, addDependentSection, getSourceQuestions }) {
  if (!show) return null;
  const sections = form.sections || [];
  return (
    <Modal isOpen={show} onClose={onClose} title={editing ? 'Edit Form' : 'Buat Form'} size="xl">
      <form onSubmit={onSubmit} className="space-y-4 max-h-[70vh] overflow-y-auto pr-2">
        <div className="grid grid-cols-1 gap-4">
          <Input label="Judul*" value={form.title_id} onChange={e => setForm({...form, title_id: e.target.value})} />
        </div>
        <div className="grid grid-cols-1 gap-4">
          <Input label="Deskripsi" value={form.description_id||''} onChange={e => setForm({...form, description_id: e.target.value})} />
        </div>
        <div className="flex gap-4">
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_public} onChange={e => setForm({...form, is_public: e.target.checked})} />Public</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.allow_multiple} onChange={e => setForm({...form, allow_multiple: e.target.checked})} />Allow Multiple</label>
        </div>

        <div className="border-t pt-4">
          <div className="flex justify-between items-center mb-3">
            <div>
              <h3 className="font-semibold">Sections</h3>
              <p className="text-xs text-gray-500">Buat section dulu, lalu tambahkan pertanyaan di dalamnya.</p>
            </div>
            <Button type="button" size="sm" onClick={addSection}><PlusIcon className="w-4 h-4 mr-1" />Buat Section</Button>
          </div>

          {sections.length === 0 ? (
            <div className="text-center py-8 border-2 border-dashed rounded-lg text-gray-500">
              <p className="font-medium mb-1">Belum ada section</p>
              <p className="text-sm">Klik <strong>Buat Section</strong> untuk memulai.</p>
            </div>
          ) : sections.map((sec, sIdx) => (
            <SectionCard
              key={sIdx}
              sIdx={sIdx}
              sec={sec}
              sections={sections}
              fieldTypes={fieldTypes}
              updateSection={updateSection}
              removeSection={removeSection}
              addField={addField}
              updateField={updateField}
              removeField={removeField}
              addDependentSection={addDependentSection}
              getSourceQuestions={getSourceQuestions}
            />
          ))}
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t">
          <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
          <Button type="submit" loading={saving}>{saving ? 'Saving...' : 'Simpan'}</Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * SectionCard
 * Satu section form: judul + deskripsi + syarat pembuka + daftar pertanyaan.
 * Section pertama tidak butuh syarat (selalu tampil); section berikutnya dibuka
 * berdasarkan jawaban sebuah pertanyaan dari section sebelumnya.
 */
function SectionCard({ sIdx, sec, sections, fieldTypes, updateSection, removeSection, addField, updateField, removeField, addDependentSection, getSourceQuestions }) {
  const isFirst = sIdx === 0;
  const sources = getSourceQuestions(sIdx);

  const condKey = sec.condition_field_id === null || sec.condition_field_id === undefined ? '' : String(sec.condition_field_id);
  const [srcS, srcF] = condKey === '' ? [NaN, NaN] : condKey.split(':').map(Number);
  const srcField = Number.isInteger(srcS) ? sections?.[srcS]?.fields?.[srcF] : null;
  const srcHasOptions = !!(srcField && srcField.options && srcField.options.length > 0);

  return (
    <div className="mb-3 border-2 rounded-lg overflow-hidden">
      <div className={`px-3 py-2 flex items-center justify-between ${isFirst ? 'bg-[#002B5C] text-white' : 'bg-amber-50 border-b'}`}>
        <div className="flex items-center gap-2">
          <span className={`text-xs font-bold px-2 py-0.5 rounded ${isFirst ? 'bg-white/20' : 'bg-amber-200 text-amber-900'}`}>
            SECTION {sIdx + 1}
          </span>
          {!isFirst && (
            <span className="text-xs text-amber-800">
              {srcField
                ? <>Terbuka jika <strong>{srcField.label_id || `Pertanyaan #${srcF + 1}`}</strong> = <strong>{sec.condition_value || '(belum diisi)'}</strong></>
                : 'Belum punya syarat pembuka'}
            </span>
          )}
          {isFirst && <span className="text-xs text-white/80">Selalu tampil</span>}
        </div>
        {!isFirst && (
          <button type="button" onClick={() => removeSection(sIdx)} className="text-red-600 hover:text-red-800" title="Hapus section">
            <TrashIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-3 bg-white">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
          <input
            placeholder="Judul Section (mis. Data Kampus) *"
            value={sec.title_id || ''}
            onChange={e => updateSection(sIdx, 'title_id', e.target.value)}
            className="px-2 py-1.5 border rounded text-sm font-medium"
          />
          <input
            placeholder="Deskripsi section (opsional)"
            value={sec.description_id || ''}
            onChange={e => updateSection(sIdx, 'description_id', e.target.value)}
            className="px-2 py-1.5 border rounded text-sm"
          />
        </div>
        {/* Syarat pembuka section */}
        {!isFirst && (
          <div className="mb-3 p-2 bg-amber-50 border border-amber-200 rounded">
            <p className="text-xs font-semibold text-amber-900 uppercase mb-2">Syarat Buka Section Ini</p>
            {sources.length === 0 ? (
              <p className="text-xs text-amber-700">
                Belum ada pertanyaan di section sebelumnya. Tambahkan pertanyaan (Dropdown/Radio) dulu agar bisa dijadikan syarat.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <select
                  value={condKey}
                  onChange={e => updateSection(sIdx, 'condition_field_id', e.target.value === '' ? null : e.target.value)}
                  className="px-2 py-1 border rounded text-sm"
                >
                  <option value="">-- pilih pertanyaan --</option>
                  {sources.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
                <select
                  value={sec.condition_operator || 'equals'}
                  onChange={e => updateSection(sIdx, 'condition_operator', e.target.value)}
                  className="px-2 py-1 border rounded text-sm"
                >
                  {operators.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                {srcHasOptions ? (
                  <select
                    value={sec.condition_value || ''}
                    onChange={e => updateSection(sIdx, 'condition_value', e.target.value)}
                    className="px-2 py-1 border rounded text-sm"
                  >
                    <option value="">-- pilih nilai --</option>
                    {(srcField.options || []).map((o, oi) => <option key={oi} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input
                    placeholder="Nilai pembanding"
                    value={sec.condition_value || ''}
                    onChange={e => updateSection(sIdx, 'condition_value', e.target.value)}
                    className="px-2 py-1 border rounded text-sm"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* Pertanyaan di dalam section */}
        <div className="flex justify-between items-center mb-2">
          <span className="text-xs font-semibold text-gray-600 uppercase">Pertanyaan ({sec.fields.length})</span>
          <Button type="button" size="xs" onClick={() => addField(sIdx)}><PlusIcon className="w-3 h-3 mr-1" />Tambah Pertanyaan</Button>
        </div>

        {sec.fields.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-3 border border-dashed rounded">
            Belum ada pertanyaan. Klik Tambah Pertanyaan.
          </p>
        ) : sec.fields.map((field, fIdx) => (
          <FieldCard
            key={fIdx}
            sIdx={sIdx}
            fIdx={fIdx}
            field={field}
            fieldTypes={fieldTypes}
            updateField={updateField}
            removeField={removeField}
            makeDependency={() => addDependentSection(`${sIdx}:${fIdx}`)}
          />
        ))}
      </div>
    </div>
  );
}

function ResponsesModal({ show, onClose, title, responses, onClear, clearing }) {
  const [search, setSearch] = useState('');
  if (!show) return null;
  
  const allResponses = responses.responses || [];
  const fields = responses.fields || [];
  const filtered = allResponses.filter(r => {
    const q = search.toLowerCase();
    if (!q) return true;
    const values = [
      r.respondent_name,
      r.respondent_email,
      new Date(r.submitted_at).toLocaleString(),
      ...fields.map(f => [
        r.answers?.[f.id],
        r.answer_files?.[f.id]?.name,
        r.answer_files?.[f.id]?.view_link,
      ]).flat()
    ];
    return values.some(v => String(v || '').toLowerCase().includes(q));
  });
  
  // Escape nilai untuk CSV (koma, kutip, newline)
  const csvCell = (val) => {
    const s = String(val ?? '');
    return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const isFileField = (f) => f.field_type === 'file';
  
  const exportCSV = () => {
    if (filtered.length === 0) return;
    
    // Headers — field upload menghasilkan 2 kolom: Nama File + Link Drive
    const headers = ['No',
      ...fields.map(f => isFileField(f)
        ? [`${f.label_id} (Nama File)`, `${f.label_id} (Link Google Drive)`]
        : f.label_id).flat(),
      'Email', 'Nama', 'Submitted'];
    
    // Rows
    const rows = filtered.map((r, i) => {
      const row = [
        i + 1,
        ...fields.map(f => {
          // Field upload: keluarkan nama file + link Google Drive
          if (isFileField(f)) {
            const af = r.answer_files?.[f.id];
            return [csvCell(af?.name || af?.drive_file_id || ''), csvCell(af?.view_link || '')];
          }
          return [csvCell(r.answers?.[f.id] || '')];
        }).flat(),
        r.respondent_email || '-',
        r.respondent_name || '-',
        new Date(r.submitted_at).toLocaleString()
      ];
      return row.join(',');
    });
    
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `form-responses-${title?.replace(/\s+/g, '-') || 'export'}-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('CSV exported');
  };

  return (
    <Modal isOpen={show} onClose={onClose} title={`Responses: ${title}`} size="xl">
      {allResponses.length === 0 ? <p className="text-center text-gray-500 py-8">Belum ada response</p> : (
        <>
          <div className="grid grid-cols-3 gap-4 mb-5">
            <Card className="p-4">
              <p className="text-2xl font-bold">{allResponses.length}</p>
              <p className="text-sm text-gray-500">Total Response</p>
            </Card>
            <Card className="p-4">
              <p className="text-2xl font-bold">{fields.length}</p>
              <p className="text-sm text-gray-500">Field</p>
            </Card>
            <Card className="p-4">
              <p className="text-2xl font-bold">{filtered.length}</p>
              <p className="text-sm text-gray-500">Hasil Filter</p>
            </Card>
          </div>

          <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between mb-4">
            <div className="relative flex-1">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                placeholder="Cari nama, email, jawaban, atau tanggal..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border rounded-lg"
              />
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={exportCSV} disabled={filtered.length === 0}><DownloadIcon className="w-4 h-4 mr-2" />Export CSV</Button>
              <Button size="sm" variant="danger" onClick={onClear} loading={clearing} disabled={responses.responses.length === 0} title="Hapus semua respons form ini">
                🗑 Kosongkan Respons
              </Button>
            </div>
          </div>

          {filtered.length === 0 ? <Card className="p-8 text-center text-gray-500">Tidak ada response yang cocok</Card> : (
          <div className="overflow-x-auto max-h-[60vh]">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b sticky top-0">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">#</th>
                  <th className="px-4 py-3 text-left font-medium">Nama</th>
                  <th className="px-4 py-3 text-left font-medium">Email</th>
                  {fields.map(f => <th key={f.id} className="px-4 py-3 text-left font-medium">{f.label_id}</th>)}
                  <th className="px-4 py-3 text-left font-medium">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y">{filtered.map((r, i) => (
                <tr key={r.id} className="hover:bg-gray-50 align-top">
                  <td className="px-4 py-3 text-gray-500">{i+1}</td>
                  <td className="px-4 py-3 font-medium whitespace-nowrap">{r.respondent_name || '-'}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{r.respondent_email || '-'}</td>
                  {fields.map(f => (
                    <td key={f.id} className="px-4 py-3 max-w-xs">
                      {r.answer_files?.[f.id] ? (
                        <div className="space-y-0.5">
                          <a href={r.answer_files[f.id].view_link} target="_blank" rel="noreferrer" className="text-blue-600 underline font-medium block break-all">
                            📎 {r.answer_files[f.id].name}
                          </a>
                          <a href={r.answer_files[f.id].view_link} target="_blank" rel="noreferrer" className="text-gray-400 text-xs break-all block">
                            {r.answer_files[f.id].view_link}
                          </a>
                        </div>
                      ) : (r.answers?.[f.id] || '-')}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{new Date(r.submitted_at).toLocaleString()}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          )}
        </>
      )}
    </Modal>
  );
}

/**
 * FieldCard
 * Satu pertanyaan di dalam section: tipe, label, opsi (bila perlu), required,
 * dan tombol "Jadikan Syarat Section Baru".
 */
function FieldCard({ sIdx, fIdx, field, fieldTypes, updateField, removeField, makeDependency }) {
  const hasOptions = ['select', 'radio', 'checkbox'].includes(field.field_type);
  const canBeSource = isAnswerable(field);
  const isFile = field.field_type === 'file';

  return (
    <div className="p-2.5 mb-2 bg-gray-50 rounded border">
      <div className="flex justify-between items-center mb-2">
        <span className="text-xs text-gray-500">Pertanyaan #{fIdx + 1}</span>
        <button type="button" onClick={() => removeField(sIdx, fIdx)} className="text-red-500 hover:text-red-700">
          <TrashIcon className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
        <select
          value={field.field_type}
          onChange={e => updateField(sIdx, fIdx, 'field_type', e.target.value)}
          className="px-2 py-1 border rounded text-sm"
        >
          {fieldTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <input
          placeholder="Label pertanyaan *"
          value={field.label_id || ''}
          onChange={e => updateField(sIdx, fIdx, 'label_id', e.target.value)}
          className="px-2 py-1 border rounded text-sm"
        />
      </div>

      {isFile && (
        <div className="mb-2 p-2 bg-white rounded border border-dashed">
          <p className="text-xs font-semibold text-gray-600 uppercase mb-2">Pengaturan Upload</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Jenis file yang diizinkan</label>
              <select
                value={field.file_allowed || 'both'}
                onChange={e => updateField(sIdx, fIdx, 'file_allowed', e.target.value)}
                className="w-full px-2 py-1 border rounded text-sm"
              >
                <option value="both">Foto & Video</option>
                <option value="image">Foto saja</option>
                <option value="video">Video saja</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Ukuran maksimal (MB, 1-30)</label>
              <input
                type="number" min="1" max="30"
                value={field.max_size_mb || 20}
                onChange={e => updateField(sIdx, fIdx, 'max_size_mb', e.target.value)}
                className="w-full px-2 py-1 border rounded text-sm"
              />
            </div>
          </div>
          <p className="text-xs text-gray-400 mt-1">File akan tersimpan otomatis ke Google Drive, dalam sub-folder sesuai nama pertanyaan ini.</p>
        </div>
      )}

      {hasOptions && (
        <div className="mb-2 p-2 bg-white rounded border border-dashed">
          <div className="flex justify-between items-center mb-2">
            <span className="text-xs font-semibold text-gray-600 uppercase">Opsi Pilihan</span>
            <Button
              type="button"
              size="xs"
              onClick={() => {
                const cur = field.options || [];
                updateField(sIdx, fIdx, 'options', [...cur, `Opsi ${cur.length + 1}`]);
              }}
            >
              + Tambah Opsi
            </Button>
          </div>
          <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
            {(field.options || []).map((opt, optIdx) => (
              <div key={optIdx} className="flex gap-1">
                <input
                  value={opt}
                  onChange={(e) => {
                    const next = [...field.options];
                    next[optIdx] = e.target.value;
                    updateField(sIdx, fIdx, 'options', next);
                  }}
                  className="flex-1 px-2 py-1 border rounded text-sm"
                  placeholder={`Opsi ${optIdx + 1}`}
                />
                <button
                  type="button"
                  onClick={() => updateField(sIdx, fIdx, 'options', field.options.filter((_, idx) => idx !== optIdx))}
                  className="p-1 text-red-500 hover:bg-red-50 rounded"
                >
                  <TrashIcon className="w-4 h-4" />
                </button>
              </div>
            ))}
            {(field.options || []).length === 0 && (
              <p className="text-xs text-gray-400 text-center py-2">Belum ada opsi. Klik Tambah Opsi.</p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={!!field.is_required}
            onChange={e => updateField(sIdx, fIdx, 'is_required', e.target.checked)}
          />Required
        </label>

        {canBeSource && (
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={makeDependency}
            title="Buat section baru yang terbuka berdasarkan jawaban pertanyaan ini"
          >
            <PlusIcon className="w-3 h-3 mr-1" />Jadikan Syarat Section Baru
          </Button>
        )}
      </div>
    </div>
  );
}

