import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircleIcon, AlertCircleIcon } from '../../components/icons';
import { Card, Button, Input, Loading, toast } from '../../components/ui';
import { useLanguageStore } from '../../hooks/useLanguage';
import api from '../../utils/api';
import { putToSignedUrl } from '../../utils/gcsUpload';
import { compressVideoToMp4 } from '../../utils/videoCompressor';
import { renameForType } from '../../utils/imageCompressor';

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
  // Status proses file per field: null | 'foto' | 'video'
  const [compressInfo, setCompressInfo] = useState({});
  // Progres kompresi video per field (0-100)
  const [videoProgress, setVideoProgress] = useState({});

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

  /**
   * Kompres foto HEMAT MEMORI (varian lokal dengan pola yang sama seperti Galeri):
   * - TIDAK memakai readAsDataURL (string 1,3x ukuran file — rawan OOM/tab putih di HP)
   * - Memakai object URL + createImageBitmap (fallback <img>)
   * - Resize maks 1600px, kualitas menurun bertahap sampai <= 4MB
   */
  const compressForForm = (file) => new Promise((resolve, reject) => {
    (async () => {
      let source = null;
      let objectUrl = null;
      try {
        if (typeof createImageBitmap === 'function') {
          source = await createImageBitmap(file);
        } else {
          objectUrl = URL.createObjectURL(file);
          source = await new Promise((res, rej) => {
            const img = new Image();
            img.onload = () => res(img);
            img.onerror = () => rej(new Error('Gagal membaca gambar'));
            img.src = objectUrl;
          });
        }
        let width = source.width;
        let height = source.height;
        const maxWidth = 1600;
        const maxHeight = 1600;
        if (width > maxWidth) { height = Math.round((height * maxWidth) / width); width = maxWidth; }
        if (height > maxHeight) { width = Math.round((width * maxHeight) / height); height = maxHeight; }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(source, 0, 0, width, height);
        if (source.close) source.close();
        const toBlob = (q) => new Promise((res, rej) => canvas.toBlob(
          (b) => (b ? res(b) : rej(new Error('Gagal mengompres'))),
          file.type === 'image/png' ? 'image/png' : 'image/jpeg',
          q
        ));
        let quality = 0.8;
        let blob = await toBlob(quality);
        while (blob.size > 4 * 1024 * 1024 && quality > 0.35) {
          quality -= 0.1;
          blob = await toBlob(quality);
        }
        resolve(blob);
      } catch (err) {
        reject(err);
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      }
    })();
  });

  const handlePickFile = async (field, file) => {
    try {
      // Validasi cepat di sisi klien (tipe & ukuran), final tetap divalidasi backend
      const rules = field.validation_rules || {};
      const allowed = rules.allowed || 'both';
      const isImage = file.type.startsWith('image/');
      const isVideoMp4 = file.type === 'video/mp4';
      const okMime = allowed === 'image'
        ? isImage
        : allowed === 'video'
          ? isVideoMp4
          : (isImage || isVideoMp4);
      if (!okMime) {
        toast.error(t('File harus berupa ' + (allowed === 'image' ? 'foto' : allowed === 'video' ? 'video MP4' : 'foto atau video MP4'),
          'File must be ' + (allowed === 'image' ? 'an image' : allowed === 'video' ? 'an MP4 video' : 'an image or MP4 video')));
        return;
      }
      const maxMb = rules.max_size_mb || 20;

      // Foto > 1MB dikompres dulu (pola sama dengan fitur Galeri)
      let fileToUpload = file;
      if (isImage && file.size > 1024 * 1024) {
        setCompressInfo(prev => ({ ...prev, [field.id]: 'foto' }));
        try {
          const compressedBlob = await compressForForm(file);
          const outType = compressedBlob.type || 'image/jpeg';
          fileToUpload = new File([compressedBlob], renameForType(file.name, outType), { type: outType });
        } catch {
          // Gagal kompres: lanjut dengan file asli (validasi ukuran backend tetap jalan)
          fileToUpload = file;
        } finally {
          setCompressInfo(prev => ({ ...prev, [field.id]: null }));
        }
      }

      // Video: hanya dikompres kalau perlu dan bila browser mendukung rekaman MP4.
      //  - ≤ 6MB  : upload apa adanya (video pendek biasanya sudah kecil → 0 detik tunggu)
      //  - 6-25MB : TURBO mode (480p, ~800kbps) → proses & upload jauh lebih cepat
      //  - > 25MB : mode standar (720p, ~1.2Mbps) agar kualitas tetap terjaga
      // Catatan: base64 (+37%) harus tetap di bawah limit body Apps Script (50MB).
      const VIDEO_SKIP_MB = 6;
      const VIDEO_TURBO_MB = 25;
      if (isVideoMp4 && file.size > VIDEO_SKIP_MB * 1024 * 1024) {
        const turbo = file.size <= VIDEO_TURBO_MB * 1024 * 1024;
        setCompressInfo(prev => ({ ...prev, [field.id]: turbo ? 'video-turbo' : 'video' }));
        let compressedBlob = null;
        try {
          compressedBlob = await compressVideoToMp4(file, {
            ...(turbo
              ? { maxWidth: 854, maxHeight: 480, videoBitsPerSecond: 800000, playbackRate: 4 }
              : { maxWidth: 1280, maxHeight: 720, videoBitsPerSecond: 1200000, playbackRate: 2 }),
            onProgress: (p) => setVideoProgress(prev => ({ ...prev, [field.id]: p })),
          });
        } catch (e) {
          // Browser tidak mendukung rekaman MP4 -> lewati kompresi,
          // file asli sudah bertipe video/mp4 (divalidasi di atas).
          compressedBlob = null;
        }
        if (compressedBlob) {
          // Pastikan nama & tipe konsisten: semuanya MP4.
          const baseName = file.name.replace(/\.[^.]+$/, '');
          fileToUpload = new File([compressedBlob], `${baseName}.mp4`, { type: 'video/mp4' });
        } else {
          // Tidak ada kompresi yang berhasil; gunakan file asli.
          fileToUpload = file;
        }
        setCompressInfo(prev => ({ ...prev, [field.id]: null }));
        setVideoProgress(prev => ({ ...prev, [field.id]: null }));
      }

      // Batas aman: base64 (+37%) harus tetap di bawah limit body Apps Script (50MB)
      const hardLimitMb = Math.min(maxMb, 25);
      if (fileToUpload.size > hardLimitMb * 1024 * 1024) {
        toast.error(t(
          `File terlalu besar (${(fileToUpload.size / 1024 / 1024).toFixed(0)}MB). Maksimal ${hardLimitMb}MB — coba video yang lebih pendek.`,
          `File too large (${(fileToUpload.size / 1024 / 1024).toFixed(0)}MB). Max ${hardLimitMb}MB — try a shorter video.`
        ));
        return;
      }
      setPendingFiles(prev => ({ ...prev, [field.id]: fileToUpload }));
    } catch (err) {
      // Apa pun yang salah, JANGAN biarkan halaman mati — tampilkan pesan saja
      setCompressInfo(prev => ({ ...prev, [field.id]: null }));
      toast.error(t('Gagal memproses file, coba file lain', 'Failed to process file, try another one'));
    }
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

      const operator = f.condition_operator || (inherited ? inherited.condition_operator : null) || 'equals';
      // 'filled' / 'not_filled' hanya cek ada/tidaknya jawaban, tanpa nilai pembanding.
      const noValue = operator === 'filled' || operator === 'not_filled';

      const expected = (f.condition_value === null || f.condition_value === undefined || f.condition_value === '')
        ? (inherited ? inherited.condition_value : '')
        : f.condition_value;
      if (!noValue && (expected === null || expected === undefined || expected === '')) return true;

      // Cocokkan berdasarkan id field (bentuk yang benar), fallback ke index (data lama)
      let condField = form.fields.find(x => String(x.id) === String(condId));
      if (!condField) condField = form.fields.find((_, i) => String(i) === String(condId));
      if (!condField) return true;

      const condValue = answers[condField.id];
      const asArray = Array.isArray(condValue)
        ? condValue.map(String)
        : (condValue === undefined || condValue === null || condValue === '' ? [] : [String(condValue)]);

      const e = String(expected ?? '').trim().toLowerCase();
      const norm = asArray.map(v => v.trim().toLowerCase());
      const isFilled = norm.some(v => v !== '');

      switch (operator) {
        case 'filled': return isFilled;
        case 'not_filled': return !isFilled;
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

  // Nama responden untuk prefix nama file di Drive.
  // Prioritas: (1) field teks/email pertama yang labelnya memuat "nama",
  //            (2) fallback: KOLOM PERTAMA form yang bisa dijawab (sesuai permintaan).
  const findRespondentName = () => {
    const answerable = visibleFields.filter(f => ANSWERABLE_TYPES.includes(f.field_type));
    const byLabel = answerable.find(f => ['text', 'email'].includes(f.field_type) &&
      /nama/i.test(`${f.label_id || ''} ${f.label_en || ''}`));
    const pick = byLabel || answerable[0];
    const v = pick ? answers[pick.id] : null;
    const text = Array.isArray(v) ? v.join('-') : v;
    return (typeof text === 'string' ? text.trim().slice(0, 60).replace(/\s+/g, '_') : '') || '';
  };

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
        // Guard: lewati field tanpa file valid — validasi required di atas
        // sudah mencegah field wajib lolos, dan required non-wajib tanpa file
        // memang tidak perlu diunggah.
        if (!file || typeof file.name !== 'string' || typeof file.size !== 'number') continue;
        const run = uploadFormFile({
          slug,
          field: f,
          file: file,
          // Prefix nama file = jawaban KOLOM PERTAMA form (nama responden
          // otomatis ikut tercantum di nama file Drive)
          respondentName: findRespondentName(),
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
        <p className="text-gray-500 mb-4 whitespace-pre-wrap break-words">{t(form.success_message_id, form.success_message_en)}</p>
      </Card>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <Card className="p-6">
          <h1 className="text-2xl font-bold mb-2 whitespace-pre-wrap break-words">{t(form.title_id, form.title_en)}</h1>
          {form.description_id && <p className="text-gray-500 mb-6 whitespace-pre-wrap break-words">{t(form.description_id, form.description_en)}</p>}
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
                compressInfo={compressInfo[field.id]}
                videoProgress={videoProgress[field.id]}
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

// Tipe field yang bisa dijawab responden (dipakai mencari kolom pertama untuk prefix nama file)
const ANSWERABLE_TYPES = ['text', 'textarea', 'email', 'number', 'date', 'select', 'radio', 'checkbox', 'rating', 'file'];
export function uploadFormFile({ slug, field, file, respondentName, onProgress }) {
  const init = async () => {
    // Guard: file tidak boleh undefined (mis. dihapus user saat upload berjalan)
    if (!file || typeof file.name !== 'string' || typeof file.size !== 'number') {
      throw new Error('File tidak valid atau sudah dihapus. Pilih ulang file-nya.');
    }
    // Prefix nama responden = jawaban kolom pertama form.
    // Prefix dipasang DI SINI (backend) agar nama file di Drive sudah benar
    // sejak awal, dan file besar tidak perlu dikirim ulang.
    const prefix = String(respondentName || '').replace(/\s+/g, '_').slice(0, 60);
    const finalName = prefix ? `${prefix}_${file.name}` : (file.name || 'file');
    const r = await api.post('/forms/uploads/init', {
      form_slug: slug,
      field_id: field.id,
      file_name: finalName,
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
    });
    return r.data.data;
  };

  const putToBridge = (uploadUrl, ticket, withProgress = true) => new Promise((resolve, reject) => {
    const toBase64 = (f) => new Promise((res, rej) => {
      const reader = new FileReader();
      reader.onload = () => res(String(reader.result).split(',')[1] || '');
      reader.onerror = () => rej(new Error('Gagal membaca file'));
      reader.readAsDataURL(f);
    });

    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);
    // CATATAN: listener upload progress memicu CORS preflight di beberapa
    // browser. Bila Apps Script menolak preflight itu, di run() ada fallback
    // yang mengulang TANPA listener (request sederhana, tanpa preflight).
    if (withProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 90));
      };
    }
    xhr.onload = () => {
      try {
        const ct = xhr.getResponseHeader('Content-Type') || '';
        const bodyText = ct.includes('json') ? xhr.responseText
          : String(xhr.responseText).replace(/^[\s\S]*?(?=\{)/, ''); // buang padding HTML/JSONP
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

  // Utilitas retry: coba beberapa kali dengan jeda bertambah (koneksi HP sering tidak stabil)
  const attempt = async (fn, tries, onRetry) => {
    let lastErr;
    for (let i = 0; i < tries; i++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (onRetry) onRetry(i + 1);
        if (i < tries - 1) await new Promise(r => setTimeout(r, 1500 * (i + 1)));
      }
    }
    throw lastErr;
  };

  return async () => {
    if (onProgress) onProgress(2);
    // 1. Tiket: retry sampai 3x
    const initd = await attempt(() => init(), 3, (n) => { if (onProgress) onProgress(2 + n * 2); });
    if (onProgress) onProgress(8);

    // 2a. GCS: PUT langsung ke bucket via signed URL (file apa adanya, bukan base64)
    if (initd.method === 'gcs') {
      const prog = (p) => { if (onProgress) onProgress(Math.max(8, p)); };
      let target = initd;
      try {
        await attempt(() => putToSignedUrl(file, target, prog), 3);
      } catch {
        // URL mungkin kedaluwarsa -> minta URL baru lalu ulangi sekali
        target = await init();
        await putToSignedUrl(file, target, prog);
      }
      if (onProgress) onProgress(96);
      const meta = await attempt(async () => {
        const r = await api.post('/forms/uploads/complete', { form_slug: slug, field_id: field.id, object: target.object });
        return r.data.data;
      }, 3);
      if (onProgress) onProgress(100);
      return meta;
    }

    // 2. Unggah ke Drive: coba 3x DENGAN progress, lalu 1x TANPA listener
    //    progress (beberapa browser menolak CORS preflight saat listener dipasang).
    const uploadOnce = (withProgress) => putToBridge(initd.upload_url, initd.ticket, withProgress);
    let uploaded;
    try {
      uploaded = await attempt(() => uploadOnce(true), 3, (n) => { if (onProgress) onProgress(8 + n * 4); });
    } catch (e1) {
      if (onProgress) onProgress(40);
      try {
        uploaded = await uploadOnce(false);
      } catch (e2) {
        // Gagal total: mintakan tiket BARU (tiket lama mungkin kedaluwarsa) lalu ulangi sekali
        const retryInit = await init();
        uploaded = await putToBridge(retryInit.upload_url, retryInit.ticket, false);
      }
    }
    if (onProgress) onProgress(96);

    // 3. Verifikasi: retry 3x (kegagalan di sini biasanya hanya masalah jaringan)
    const meta = await attempt(() => complete(uploaded), 3);
    if (onProgress) onProgress(100);
    return meta;
  };
}

// Teks yang ditampilkan di elemen yangcollapse spasi (mis. isi <option> di
// dalam <select>) diringkas ke satu baris; baris baru diganti " · ".
const oneLine = (v) => String(v ?? '').trim().replace(/(?:[ \t]*\r?\n[ \t]*)+/g, ' · ');

function FieldRenderer({ field, value, onChange, onCheckbox, t, uploadingProgress, pendingFile, onPickFile, onRemoveFile, compressInfo, videoProgress }) {
  const label = t(field.label_id, field.label_en) + (field.is_required ? ' *' : '');
  const ph = t(field.placeholder_id, field.placeholder_en) || '';
  
  if (field.field_type === 'heading') return <h3 className="text-lg font-semibold pt-4 whitespace-pre-wrap break-words">{t(field.label_id, field.label_en)}</h3>;
  if (field.field_type === 'paragraph') return <p className="text-gray-600 whitespace-pre-wrap break-words">{t(field.label_id, field.label_en)}</p>;

  // Field upload file (foto/video) — file diunggah saat tombol Kirim ditekan
  if (field.field_type === 'file') {
    const rules = field.validation_rules || {};
    const allowed = rules.allowed || 'both';
    const accept = allowed === 'image' ? 'image/*' : allowed === 'video' ? 'video/*' : 'image/*,video/*';
    const maxMb = rules.max_size_mb || 20;
    const progress = typeof uploadingProgress === 'number' ? uploadingProgress : null;
    return (
      <div>
        <label className="block text-sm font-medium mb-1 whitespace-pre-wrap break-words">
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
        {compressInfo && (
          <p className="text-xs text-gray-500 mt-1 animate-pulse">
            {compressInfo === 'video-turbo'
              ? t(`Mengompres video (mode cepat)... ${videoProgress || 0}%`, `Compressing video (fast mode)... ${videoProgress || 0}%`)
              : compressInfo === 'video'
                ? t(`Mengompres video... ${videoProgress || 0}%`, `Compressing video... ${videoProgress || 0}%`)
                : t('Mengompres foto...', 'Compressing photo...')}
          </p>
        )}
      </div>
    );
  }
  
  if (field.field_type === 'textarea') return (
    <div><label className="block text-sm font-medium mb-1 whitespace-pre-wrap break-words">{label}</label>
      <textarea value={value} onChange={e => onChange(field.id, e.target.value)} placeholder={ph} required={field.is_required} className="w-full px-3 py-2 border rounded-lg whitespace-pre-wrap" rows={4} /></div>
  );
  
  if (field.field_type === 'select') return (
    <div><label className="block text-sm font-medium mb-1 whitespace-pre-wrap break-words">{label}</label>
      <select value={value} onChange={e => onChange(field.id, e.target.value)} required={field.is_required} className="w-full px-3 py-2 border rounded-lg">
        <option value="">{t('Pilih...', 'Select...')}</option>
        {(field.options || []).map(opt => <option key={opt} value={opt}>{oneLine(opt)}</option>)}
      </select></div>
  );
  
  if (field.field_type === 'radio') return (
    <div><label className="block text-sm font-medium mb-2 whitespace-pre-wrap break-words">{label}</label>
      <div className="space-y-2">{(field.options || []).map(opt => (
        <label key={opt} className="flex items-start gap-2 whitespace-pre-wrap break-words"><input type="radio" className="mt-1" name={`field-${field.id}`} value={opt} checked={value === opt} onChange={() => onChange(field.id, opt)} required={field.is_required} />{opt}</label>
      ))}</div></div>
  );
  
  if (field.field_type === 'checkbox') return (
    <div><label className="block text-sm font-medium mb-2 whitespace-pre-wrap break-words">{label}</label>
      <div className="space-y-2">{(field.options || []).map(opt => (
        <label key={opt} className="flex items-start gap-2 whitespace-pre-wrap break-words"><input type="checkbox" className="mt-1" checked={(value || []).includes(opt)} onChange={e => onCheckbox(field.id, opt, e.target.checked)} />{opt}</label>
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
