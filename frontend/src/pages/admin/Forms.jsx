import { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { PlusIcon, EditIcon, TrashIcon, EyeIcon, FileTextIcon, CopyIcon, BarChartIcon, DownloadIcon, SearchIcon } from '../../components/icons';
import { Card, Button, Modal, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

const fieldTypes = [
  { value: 'text', label: 'Text' }, { value: 'textarea', label: 'Text Area' },
  { value: 'email', label: 'Email' }, { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' }, { value: 'select', label: 'Dropdown' },
  { value: 'radio', label: 'Radio' }, { value: 'checkbox', label: 'Checkbox' },
  { value: 'rating', label: 'Rating' }, { value: 'heading', label: 'Heading' },
];

const emptyForm = { title_id: '', description_id: '', is_public: true, allow_multiple: false, fields: [] };
const emptyField = { field_type: 'text', label_id: '', options: [], is_required: false };

export default function AdminForms() {
  const { isAdmin } = useOutletContext() || {};
  const [forms, setForms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showResponses, setShowResponses] = useState(null);
  const [responses, setResponses] = useState({ responses: [], fields: [] });
  const [editingForm, setEditingForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const fetchForms = () => api.get('/forms').then(r => setForms(r.data.data || [])).catch(() => toast.error('Gagal memuat')).finally(() => setLoading(false));
  useEffect(() => { fetchForms(); }, []);

  const handleEdit = async (f) => {
    const res = await api.get(`/forms/admin/${f.id}`);
    setForm({ ...res.data.data, fields: res.data.data.fields || [] });
    setEditingForm(f); setShowModal(true);
  };

  const handleViewResponses = async (f) => {
    const res = await api.get(`/forms/${f.id}/responses`);
    setResponses(res.data.data); setShowResponses(f);
  };

  const addField = () => setForm(p => ({ ...p, fields: [...p.fields, { ...emptyField }] }));
  const updateField = (i, k, v) => setForm(p => { const f = [...p.fields]; f[i] = { ...f[i], [k]: v }; return { ...p, fields: f }; });
  const removeField = (i) => setForm(p => ({ ...p, fields: p.fields.filter((_, x) => x !== i) }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title_id) { toast.error('Judul wajib diisi'); return; }
    const emptyLabel = form.fields.findIndex(f => !f.label_id || !f.label_id.trim());
    if (emptyLabel !== -1) { toast.error(`Label field #${emptyLabel + 1} wajib diisi`); return; }
    setSaving(true);
    const cleaned = {
      ...form,
      title_en: form.title_en || form.title_id,
      success_message_en: form.success_message_en || form.success_message_id,
      fields: form.fields.map(f => ({ ...f, label_id: f.label_id.trim(), label_en: f.label_en || f.label_id.trim() }))
    };
    try {
      editingForm ? await api.put(`/forms/${editingForm.id}`, cleaned) : await api.post('/forms', cleaned);
      toast.success('Berhasil'); setShowModal(false); setForm(emptyForm); setEditingForm(null); fetchForms();
    } catch (err) { toast.error(err.response?.data?.message || err.response?.data?.errors?.[0]?.message || 'Gagal menyimpan form'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!confirm('Hapus form ini?')) return;
    await api.delete(`/forms/${id}`); toast.success('Dihapus'); fetchForms();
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
            <div><h3 className="font-semibold">{f.title_id}</h3><p className="text-sm text-gray-500">{f.field_count} fields · {f.response_count} responses</p></div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => copyLink(f.slug)}><CopyIcon className="w-4 h-4" /></Button>
              <Button variant="secondary" size="sm" onClick={() => handleViewResponses(f)}><BarChartIcon className="w-4 h-4" /></Button>
              <Button variant="secondary" size="sm" onClick={() => window.open(`/form/${f.slug}`, '_blank')}><EyeIcon className="w-4 h-4" /></Button>
              {isAdmin && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => handleEdit(f)}><EditIcon className="w-4 h-4" /></Button>
                  <Button variant="danger" size="sm" onClick={() => handleDelete(f.id)}><TrashIcon className="w-4 h-4" /></Button>
                </>
              )}
            </div>
          </Card>
        ))}</div>
      )}

      <FormModal show={showModal} onClose={() => setShowModal(false)} form={form} setForm={setForm} onSubmit={handleSubmit} saving={saving} editing={!!editingForm} fieldTypes={fieldTypes} addField={addField} updateField={updateField} removeField={removeField} />
      <ResponsesModal show={!!showResponses} onClose={() => setShowResponses(null)} title={showResponses?.title_id} responses={responses} />
    </div>
  );
}

function FormModal({ show, onClose, form, setForm, onSubmit, saving, editing, fieldTypes, addField, updateField, removeField }) {
  if (!show) return null;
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
          <div className="flex justify-between mb-3"><h3 className="font-semibold">Fields</h3><Button type="button" size="sm" onClick={addField}><PlusIcon className="w-4 h-4 mr-1" />Add</Button></div>
          {form.fields.map((field, i) => (
            <div key={i} className="p-3 mb-2 bg-gray-50 rounded border">
              <div className="flex justify-between mb-2"><span className="text-xs text-gray-500">#{i+1}</span><button type="button" onClick={() => removeField(i)} className="text-red-500"><TrashIcon className="w-4 h-4" /></button></div>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <select value={field.field_type} onChange={e => updateField(i, 'field_type', e.target.value)} className="px-2 py-1 border rounded text-sm">{fieldTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
                <input placeholder="Label" value={field.label_id} onChange={e => updateField(i, 'label_id', e.target.value)} className="px-2 py-1 border rounded text-sm" />
              </div>
              {['select', 'radio', 'checkbox'].includes(field.field_type) && (
                <div className="mb-2 p-2 bg-gray-50 rounded border border-dashed">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs font-semibold text-gray-600 uppercase">Opsi Dropdown/Pilihan:</span>
                    <Button 
                      type="button" 
                      size="xs" 
                      onClick={() => {
                        const newOptions = [...(field.options || []), `Option ${(field.options || []).length + 1}`];
                        updateField(i, 'options', newOptions);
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
                            const newOptions = [...field.options];
                            newOptions[optIdx] = e.target.value;
                            updateField(i, 'options', newOptions);
                          }}
                          className="flex-1 px-2 py-1 border rounded text-sm"
                          placeholder={`Opsi ${optIdx + 1}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const newOptions = field.options.filter((_, idx) => idx !== optIdx);
                            updateField(i, 'options', newOptions);
                          }}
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
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={field.is_required} onChange={e => updateField(i, 'is_required', e.target.checked)} />Required</label>
            </div>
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

function ResponsesModal({ show, onClose, title, responses }) {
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
      ...fields.map(f => r.answers?.[f.id])
    ];
    return values.some(v => String(v || '').toLowerCase().includes(q));
  });
  
  const exportCSV = () => {
    if (filtered.length === 0) return;
    
    // Headers
    const headers = ['No', ...fields.map(f => f.label_id), 'Email', 'Nama', 'Submitted'];
    
    // Rows
    const rows = filtered.map((r, i) => {
      const row = [
        i + 1,
        ...fields.map(f => {
          const val = r.answers?.[f.id] || '';
          // Escape quotes and wrap in quotes if contains comma
          if (typeof val === 'string' && (val.includes(',') || val.includes('"') || val.includes('\n'))) {
            return `"${val.replace(/"/g, '""')}"`;
          }
          return val;
        }),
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
            <Button size="sm" onClick={exportCSV}><DownloadIcon className="w-4 h-4 mr-2" />Export CSV</Button>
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
                  {fields.map(f => <td key={f.id} className="px-4 py-3 max-w-xs truncate">{r.answers?.[f.id] || '-'}</td>)}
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
