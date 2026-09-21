import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircleIcon, AlertCircleIcon } from '../../components/icons';
import { Card, Button, Input, Loading, toast } from '../../components/ui';
import { useLanguageStore } from '../../hooks/useLanguage';
import api from '../../utils/api';
import { compressImage } from '../../utils/imageCompressor';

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
  // File yang dipilih per field upload (belum terunggah — diunggah saat submit)
  const [pendingFiles, setPendingFiles] = useState({});
  // Progres upload per field (0-100)
  const [uploadProgress, setUploadProgress] = useState({});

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

  const handlePickFile = async (field, file) => {
    // Validasi cepat di sisi klien (tipe & ukuran), final tetap divalidasi backend
    const rules = field.validation_rules || {};
    const allowed = rules.allowed || 'both';
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    const okMime = allowed === 'image' ? isImage : allowed === 'video' ? isVideo : (isImage || isVideo);
    if (!okMime) {
      toast.error(t('File harus berupa ' + (allowed === 'image' ? 'foto' : allowed === 'video' ? 'video' : 'foto/video'),
        'File must be ' + (allowed === 'image' ? 'an image' : allowed === 'video' ? 'a video' : 'an image or video')));
      return;
    }
    const maxMb = rules.max_size_mb || 20;

    // Foto > 1MB dikompres dulu (pola sama dengan fitur Galeri):
    // resize ke maks 1920x1080 + kualitas menurun bertahap sampai <= 4MB
    let fileToUpload = file;
    if (isImage && file.size > 1024 * 1024) {
      try {
        const compressedBlob = await compressImage(file, {
          maxWidth: 1920,
          maxHeight: 1080,
          quality: 0.85,
          maxSizeMB: 4,
        });
        fileToUpload = new File([compressedBlob], file.name, { type: compressedBlob.type || 'image/jpeg' });
      } catch {
        // Gagal kompres: lanjut dengan file asli (validasi ukuran backend tetap jalan)
        fileToUpload = file;
      }
    }

    if (fileToUpload.size > maxMb * 1024 * 1024) {
      toast.error(t(`Ukuran file maksimal ${maxMb}MB`, `Maximum file size is ${maxMb}MB`));
      return;
    }
    setPendingFiles(prev => ({ ...prev, [field.id]: fileToUpload }));
  };

  const handleRemoveFile = (fieldId) => setPendingFiles(prev => {
    const next = { ...prev };
    delete next[fieldId];
    return next;
  });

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
      if (f.field_type === 'file') return !pendingFiles[f.id];
      const v = answers[f.id];
      if (Array.isArray(v)) return v.length === 0;
      return v === undefined || v === null || String(v).trim() === '';
    });
    if (missing) {
      toast.error(t(`"${missing.label_id}" wajib diisi`, `"${missing.label_en || missing.label_id}" is required`));
      return;
    }

    setSubmitting(true);
    try {
      // 1. Unggah semua file field upload (langsung ke Drive via jembatan)
      const fileAnswers = {};
      for (const f of visibleFields) {
        if (f.field_type !== 'file') continue;
        const file = pendingFiles[f.id];
        if (!file) continue;
        const run = uploadFormFile({
          slug,
          field: f,
          file,
          onProgress: (p) => setUploadProgress(prev => ({ ...prev, [f.id]: p })),
        });
        fileAnswers[f.id] = await run();
      }

      // 2. Kumpulkan jawaban teks field yang terlihat saja
      const payload = {};
      Object.entries(answers).forEach(([id, v]) => {
        if (!isVisible({ id })) return;
        if (Array.isArray(v) ? v.length : String(v ?? '').trim() !== '') payload[id] = v;
      });
      // 3. Tambahkan metadata file sebagai jawaban
      Object.entries(fileAnswers).forEach(([id, meta]) => { payload[id] = meta; });

      await api.post(`/forms/${slug}/submit`, { answers: payload });
      setSubmitted(true);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed');
    } finally {
      setSubmitting(false);
      setUploadProgress({});
    }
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
              <FieldRenderer
                key={field.id}
                field={field}
                value={answers[field.id]}
                onChange={updateAnswer}
                onCheckbox={handleCheckbox}
                t={t}
                slug={slug}
                pendingFile={pendingFiles[field.id]}
                onPickFile={(file) => handlePickFile(field, file)}
                onRemoveFile={() => handleRemoveFile(field.id)}
                uploadingProgress={uploadProgress[field.id]}
              />
            ))}
            <Button type="submit" className="w-full" loading={submitting}>{t('Kirim', 'Submit')}</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

/**
 * FileUploadField
 * Field upload foto/video untuk form publik.
 * Alur (dirancang agar file TIDAK melewati server API yang dibatasi 4,5MB):
 *   1. Saat submit, minta tiket upload ke backend  -> POST /forms/uploads/init
 *   2. Browser mengunggah file (base64) LANGSUNG ke Apps Script Web App
 *      yang menyimpannya ke Google Drive (sub-folder per nama pertanyaan)
 *   3. Verifikasi via backend                      -> POST /forms/uploads/complete
 *   4. Metadata file dikirim sebagai jawaban field
 */
export function uploadFormFile({ slug, field, file, onProgress }) {
  const init = async () => {
    const r = await api.post('/forms/uploads/init', {
      form_slug: slug,
      field_id: field.id,
      file_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
    });
    return r.data.data;
  };

  const putToBridge = (uploadUrl, ticket) => new Promise((resolve, reject) => {
    const toBase64 = (f) => new Promise((res, rej) => {
      const reader = new FileReader();
      reader.onload = () => res(String(reader.result).split(',')[1] || '');
      reader.onerror = () => rej(new Error('Gagal membaca file'));
      reader.readAsDataURL(f);
    });

    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 90));
    };
    xhr.onload = async () => {
      try {
        const ct = xhr.getResponseHeader('Content-Type') || '';
        const bodyText = ct.includes('json') ? xhr.responseText
          : String(xhr.responseText).replace(/^[\s\S]*?(?=\{)/, ''); // buang padding JSONP
        const data = JSON.parse(bodyText);
        if (!data.ok) return reject(new Error(data.error || 'Upload ke Drive gagal'));
        resolve(data);
      } catch (err) {
        reject(new Error('Respons tidak valid dari layanan upload'));
      }
    };
    xhr.onerror = () => reject(new Error('Koneksi ke layanan upload gagal'));
    toBase64(file).then((b64) => {
      const fd = new FormData();
      fd.append('ticket', ticket);
      fd.append('file_b64', b64);
      xhr.send(fd);
    }).catch(reject);
  });

  const complete = async (uploaded) => {
    // Kirim metadata lengkap: bila kredensial GOOGLE_* tersedia di backend,
    // server memverifikasi ulang via Drive; jika tidak, metadata ini yang dipakai.
    const r = await api.post('/forms/uploads/complete', {
      form_slug: slug,
      field_id: field.id,
      drive_file_id: uploaded.drive_file_id,
      name: uploaded.name,
      mime_type: uploaded.mime_type,
      size: uploaded.size,
      view_link: uploaded.view_link,
    });
    return r.data.data;
  };

  return async () => {
    if (onProgress) onProgress(2);
    const initd = await init();
    if (onProgress) onProgress(8);
    const uploaded = await putToBridge(initd.upload_url, initd.ticket);
    if (onProgress) onProgress(96);
    const meta = await complete(uploaded);
    if (onProgress) onProgress(100);
    return meta;
  };
}

function FieldRenderer({ field, value, onChange, onCheckbox, t, uploadingProgress, pendingFile, onPickFile, slug }) {
  const label = t(field.label_id, field.label_en) + (field.is_required ? ' *' : '');
  const ph = t(field.placeholder_id, field.placeholder_en) || '';
  
  if (field.field_type === 'heading') return <h3 className="text-lg font-semibold pt-4">{t(field.label_id, field.label_en)}</h3>;
  if (field.field_type === 'paragraph') return <p className="text-gray-600">{t(field.label_id, field.label_en)}</p>;

  // Field upload file (foto/video) — file diunggah saat tombol Kirim ditekan
  if (field.field_type === 'file') {
    const rules = field.validation_rules || {};
    const allowed = rules.allowed || 'both';
    const accept = allowed === 'image' ? 'image/*' : allowed === 'video' ? 'video/*' : 'image/*,video/*';
    const maxMb = rules.max_size_mb || 20;
    const progress = typeof uploadingProgress === 'number' ? uploadingProgress : null;
    return (
      <div>
        <label className="block text-sm font-medium mb-1">
          {label} <span className="text-gray-400 font-normal">({t(`maks ${maxMb}MB`, `max ${maxMb}MB`)})</span>
        </label>
        {pendingFile ? (
          <div className="flex items-center justify-between gap-2 p-2 border rounded-lg bg-gray-50">
            <span className="text-sm truncate">
              {pendingFile.type.startsWith('video/') ? '🎬' : '🖼️'} {pendingFile.name}
              <span className="text-gray-400 ml-1">({(pendingFile.size / 1024 / 1024).toFixed(1)} MB)</span>
            </span>
            {progress === null && (
              <button type="button" onClick={onRemoveFile} className="text-red-500 hover:text-red-700 text-sm shrink-0">
                ✕
              </button>
            )}
          </div>
        ) : (
          <input
            type="file"
            accept={accept}
            onChange={(e) => e.target.files?.[0] && onPickFile(e.target.files[0])}
            required={field.is_required}
            className="w-full text-sm border rounded-lg px-3 py-2 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-[#002B5C] file:text-white"
          />
        )}
        {progress !== null && (
          <div className="mt-2">
            <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
              <div className="h-full bg-[#002B5C] transition-all duration-200" style={{ width: `${progress}%` }} />
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {t(`Mengunggah ke Drive... ${progress}%`, `Uploading to Drive... ${progress}%`)}
            </p>
          </div>
        )}
      </div>
    );
  }
  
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
