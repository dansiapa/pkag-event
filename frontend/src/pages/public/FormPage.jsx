import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { CheckCircleIcon, AlertCircleIcon, ArrowLeftIcon } from '../../components/icons';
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

  const shouldShow = (field) => {
    if (!field.condition_field_id) return true;
    const condField = form.fields.find((_, i) => i === field.condition_field_id);
    if (!condField) return true;
    const condValue = answers[condField.id];
    if (field.condition_operator === 'equals') return condValue === field.condition_value;
    if (field.condition_operator === 'not_equals') return condValue !== field.condition_value;
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post(`/forms/${slug}/submit`, { answers });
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
        <Link to="/"><Button>{t('Kembali', 'Back')}</Button></Link>
      </Card>
    </div>
  );

  if (submitted) return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="p-8 text-center max-w-md"><CheckCircleIcon className="w-16 h-16 text-green-500 mx-auto mb-4" />
        <h1 className="text-xl font-bold mb-2">{t('Berhasil!', 'Success!')}</h1>
        <p className="text-gray-500 mb-4">{t(form.success_message_id, form.success_message_en)}</p>
        <Link to="/"><Button>{t('Kembali', 'Back')}</Button></Link>
      </Card>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <Link to="/" className="inline-flex items-center text-gray-500 hover:text-gray-700 mb-4"><ArrowLeftIcon className="w-4 h-4 mr-1" />{t('Kembali', 'Back')}</Link>
        <Card className="p-6">
          <h1 className="text-2xl font-bold mb-2">{t(form.title_id, form.title_en)}</h1>
          {form.description_id && <p className="text-gray-500 mb-6">{t(form.description_id, form.description_en)}</p>}
          <form onSubmit={handleSubmit} className="space-y-4">
            {form.fields.filter(shouldShow).map(field => (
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
