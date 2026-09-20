import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircleIcon, AlertCircleIcon } from '../../components/icons';
import { Card, Button, Input, Loading, toast } from '../../components/ui';
import { useLanguageStore } from '../../hooks/useLanguage';
import api from '../../utils/api';

export default function FormPage() {
  const { slug } = useParams();
  const { language } = useLanguageStore();
  const t = (idText, enText) => language === 'en' ? (enText || idText) : idText;
  
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);
  const [answers, setAnswers] = useState({});

  useEffect(() => {
    api.get(`/forms/${slug}`)
      .then(res => { setForm(res.data.data); initAnswers(res.data.data.fields); })
      .catch(err => setError(err.response?.data?.message || 'Form not found'))
      .finally(() => setLoading(false));
  }, [slug]);

  const initAnswers = (fields) => {
    const init = {};
    fields.forEach(f => { init[f.id] = f.field_type === 'checkbox' ? [] : ''; });
    setAnswers(init);
  };

  const updateAnswer = (fieldId, value) => setAnswers(prev => ({ ...prev, [fieldId]: value }));

  const handleCheckbox = (fieldId, option, checked) => {
    setAnswers(prev => {
      const current = prev[fieldId] || [];
      return { ...prev, [fieldId]: checked ? [...current, option] : current.filter(o => o !== option) };
    });
  };

  /**
   * Menentukan apakah sebuah field harus ditampilkan berdasarkan logika kondisional.
   * `condition_field_id` adalah id field sumber di database, tetapi data lama bisa berisi
   * index array, jadi keduanya didukung.
   *
   * Untuk data lama, pertanyaan di dalam section bersyarat belum menyimpan kondisinya
   * sendiri. Karena itu kita juga mewarisi kondisi dari heading section terdekat di atasnya.
   */
  const shouldShow = (field) => {
    const check = (f, inherited) => {
      const condId = (f.condition_field_id === null || f.condition_field_id === undefined || f.condition_field_id === '')
        ? (inherited ? inherited.condition_field_id : null)
        : f.condition_field_id;
      if (condId === null || condId === undefined || condId === '') return true;

      const expected = (f.condition_value === null || f.condition_value === undefined || f.condition_value === '')
        ? (inherited ? inherited.condition_value : '')
        : f.condition_value;
      if (expected === null || expected === undefined || expected === '') return true;

      const operator = f.condition_operator || (inherited ? inherited.condition_operator : null) || 'equals';

      // Cocokkan berdasarkan id field (bentuk yang benar), fallback ke index (data lama)
      let condField = form.fields.find(x => String(x.id) === String(condId));
      if (!condField) condField = form.fields.find((_, i) => String(i) === String(condId));
      if (!condField) return true;

      const condValue = answers[condField.id];
      const asArray = Array.isArray(condValue)
        ? condValue.map(String)
        : (condValue === undefined || condValue === null || condValue === '' ? [] : [String(condValue)]);

      const e = String(expected).trim().toLowerCase();
      const norm = asArray.map(v => v.trim().toLowerCase());

      switch (operator) {
        case 'not_equals': return !norm.includes(e);
        case 'includes': return norm.some(v => v.includes(e));
        case 'not_includes': return !norm.some(v => v.includes(e));
        case 'equals':
        default: return norm.includes(e);
      }
    };

    if (!form || !Array.isArray(form.fields)) return true;

    // Cari heading section terdekat di atas field ini untuk mewarisi kondisinya
    const idx = form.fields.findIndex(x => String(x.id) === String(field.id));
    let inherited = null;
    if (idx > 0) {
      for (let i = idx - 1; i >= 0; i--) {
        const f = form.fields[i];
        if (f.field_type === 'heading' || f.field_type === 'paragraph') {
          inherited = f;
          break;
        }
      }
    }

    return check(field, inherited);
  };

  /** Field terlihat yang punya jawaban -> dipakai untuk validasi required & payload submit */
  const visibleFields = form && Array.isArray(form.fields) ? form.fields.filter(shouldShow) : [];

  const isVisible = (field) => visibleFields.some(f => String(f.id) === String(field.id));

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validasi required hanya untuk field yang benar-benar terlihat
    const missing = visibleFields.find(f => {
      if (!f.is_required || f.field_type === 'heading' || f.field_type === 'paragraph') return false;
      const v = answers[f.id];
      if (Array.isArray(v)) return v.length === 0;
      return v === undefined || v === null || String(v).trim() === '';
    });
    if (missing) {
      toast.error(t(`"${missing.label_id}" wajib diisi`, `"${missing.label_en || missing.label_id}" is required`));
      return;
    }

    // Kirim jawaban field yang terlihat saja
    const payload = {};
    Object.entries(answers).forEach(([id, v]) => {
      if (!isVisible({ id })) return;
      if (Array.isArray(v) ? v.length : String(v ?? '').trim() !== '') payload[id] = v;
    });

    setSubmitting(true);
    try {
      await api.post(`/forms/${slug}/submit`, { answers: payload });
      setSubmitted(true);
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
    finally { setSubmitting(false); }
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loading size="lg" /></div>;
  
  if (error) return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="p-8 text-center max-w-md"><AlertCircleIcon className="w-16 h-16 text-red-500 mx-auto mb-4" />
        <h1 className="text-xl font-bold mb-2">{t('Form Tidak Ditemukan', 'Form Not Found')}</h1>
        <p className="text-gray-500 mb-4">{error}</p>
      </Card>
    </div>
  );

  if (submitted) return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="p-8 text-center max-w-md"><CheckCircleIcon className="w-16 h-16 text-green-500 mx-auto mb-4" />
        <h1 className="text-xl font-bold mb-2">{t('Berhasil!', 'Success!')}</h1>
        <p className="text-gray-500 mb-4">{t(form.success_message_id, form.success_message_en)}</p>
      </Card>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <Card className="p-6">
          <h1 className="text-2xl font-bold mb-2">{t(form.title_id, form.title_en)}</h1>
          {form.description_id && <p className="text-gray-500 mb-6">{t(form.description_id, form.description_en)}</p>}
          <form onSubmit={handleSubmit} className="space-y-4">
            {visibleFields.map(field => (
              <FieldRenderer key={field.id} field={field} value={answers[field.id]} onChange={updateAnswer} onCheckbox={handleCheckbox} t={t} />
            ))}
            <Button type="submit" className="w-full" loading={submitting}>{t('Kirim', 'Submit')}</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

function FieldRenderer({ field, value, onChange, onCheckbox, t }) {
  const label = t(field.label_id, field.label_en) + (field.is_required ? ' *' : '');
  const ph = t(field.placeholder_id, field.placeholder_en) || '';
  
  if (field.field_type === 'heading') return <h3 className="text-lg font-semibold pt-4">{t(field.label_id, field.label_en)}</h3>;
  if (field.field_type === 'paragraph') return <p className="text-gray-600">{t(field.label_id, field.label_en)}</p>;
  
  if (field.field_type === 'textarea') return (
    <div><label className="block text-sm font-medium mb-1">{label}</label>
      <textarea value={value} onChange={e => onChange(field.id, e.target.value)} placeholder={ph} required={field.is_required} className="w-full px-3 py-2 border rounded-lg" rows={4} /></div>
  );
  
  if (field.field_type === 'select') return (
    <div><label className="block text-sm font-medium mb-1">{label}</label>
      <select value={value} onChange={e => onChange(field.id, e.target.value)} required={field.is_required} className="w-full px-3 py-2 border rounded-lg">
        <option value="">{t('Pilih...', 'Select...')}</option>
        {(field.options || []).map(opt => <option key={opt} value={opt}>{opt}</option>)}
      </select></div>
  );
  
  if (field.field_type === 'radio') return (
    <div><label className="block text-sm font-medium mb-2">{label}</label>
      <div className="space-y-2">{(field.options || []).map(opt => (
        <label key={opt} className="flex items-center gap-2"><input type="radio" name={`field-${field.id}`} value={opt} checked={value === opt} onChange={() => onChange(field.id, opt)} required={field.is_required} />{opt}</label>
      ))}</div></div>
  );
  
  if (field.field_type === 'checkbox') return (
    <div><label className="block text-sm font-medium mb-2">{label}</label>
      <div className="space-y-2">{(field.options || []).map(opt => (
        <label key={opt} className="flex items-center gap-2"><input type="checkbox" checked={(value || []).includes(opt)} onChange={e => onCheckbox(field.id, opt, e.target.checked)} />{opt}</label>
      ))}</div></div>
  );
  
  if (field.field_type === 'rating') return (
    <div><label className="block text-sm font-medium mb-2">{label}</label>
      <div className="flex gap-2">{[1,2,3,4,5].map(n => (
        <button key={n} type="button" onClick={() => onChange(field.id, n)} className={`w-10 h-10 rounded-full border-2 font-bold ${value >= n ? 'bg-yellow-400 border-yellow-400' : 'border-gray-300'}`}>{n}</button>
      ))}</div></div>
  );
  
  const inputType = { email: 'email', phone: 'tel', number: 'number', date: 'date' }[field.field_type] || 'text';
  return <Input label={label} type={inputType} value={value} onChange={e => onChange(field.id, e.target.value)} placeholder={ph} required={field.is_required} />;
}
