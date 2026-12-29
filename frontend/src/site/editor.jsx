// Komponen editor untuk Admin → Tampilan Website.
import { useRef, useState } from 'react';
import { toast } from '../components/ui';
import api from '../utils/api';
import { compressImage } from '../utils/imageCompressor';
import { assetUrl, uid } from './helpers';

const inputCls = 'w-full h-9 px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';
const labelCls = 'block text-xs font-semibold text-gray-600 mb-1';

// ---------- definisi field ----------
const T = (k, label, extra = {}) => ({ k, label, kind: 'i18n', ...extra });
const TA = (k, label, extra = {}) => ({ k, label, kind: 'i18n', multiline: true, ...extra });
const URL_ = (k, label, extra = {}) => ({ k, label, kind: 'url', ...extra });
const IMG = (k, label, extra = {}) => ({ k, label, kind: 'image', ...extra });
const SEL = (k, label, options, extra = {}) => ({ k, label, kind: 'select', options, ...extra });
const TOG = (k, label, extra = {}) => ({ k, label, kind: 'toggle', ...extra });
const EV = (k, label, extra = {}) => ({ k, label, kind: 'event', ...extra });
const TXT = (k, label, extra = {}) => ({ k, label, kind: 'text', ...extra });
const NUM = (k, label, extra = {}) => ({ k, label, kind: 'number', ...extra });
const DT = (k, label, extra = {}) => ({ k, label, kind: 'datetime', ...extra });
const LIST = (k, label, fields, make, extra = {}) => ({ k, label, kind: 'list', fields, make, ...extra });

const TARGET = [['register', 'Langsung ke form booking'], ['detail', 'Ke halaman detail event']];

export const SECTION_FIELDS = {
  hero: [T('kicker', 'Teks kecil di atas judul'), T('title', 'Judul'), T('subtitle', 'Subjudul'),
    SEL('align', 'Rata teks', [['left', 'Kiri'], ['center', 'Tengah']])],
  upcoming: [
    T('kicker', 'Teks kecil di atas judul'), T('title', 'Judul'), T('subtitle', 'Subjudul'),
    T('banner', 'Banner kartu utama', { hint: '{date} = tanggal event, {event} = nama event' }),
    T('button', 'Tombol kartu event'), SEL('button_target', 'Tombol mengarah ke', TARGET),
    LIST('cards', 'Kartu carousel', [
      SEL('source', 'Jenis kartu', [['event', 'Event (dari data event)'], ['custom', 'Kartu sendiri (mis. Coming Soon)']]),
      EV('event_id', 'Event', { showIf: (c) => c.source === 'event', auto: 'Otomatis: event terdekat' }),
      TOG('featured', 'Tampil di tengah saat halaman dibuka'),
      T('title', 'Judul kartu', { hint: 'Kosongkan untuk memakai nama event' }),
      IMG('image', 'Gambar', { hint: 'Kosongkan untuk memakai poster event' }),
      T('badge', 'Teks di atas gambar (mis. COMING SOON)', { showIf: (c) => c.source !== 'event' }),
      URL_('link', 'Link kartu', { showIf: (c) => c.source !== 'event' }),
      T('button', 'Teks tombol', { showIf: (c) => c.source !== 'event' }),
    ], () => ({ id: uid('c'), source: 'custom', title: 'COMING SOON', badge: 'COMING SOON', image: '', link: '' }),
    { itemTitle: (c, events) => (c.source === 'event' ? `Event: ${events.find((e) => String(e.id) === String(c.event_id))?.name_id || 'otomatis'}` : (c.title?.id || c.title || 'Kartu')) }),
  ],
  highlights: [
    TOG('countdown_visible', 'Tampilkan kartu countdown'),
    T('countdown_title', 'Judul countdown'), T('countdown_side', 'Teks samping countdown'),
    SEL('countdown_target', 'Hitung mundur ke', [['featured', 'Event terdekat'], ['event', 'Event tertentu'], ['custom', 'Tanggal sendiri']]),
    EV('countdown_event_id', 'Event', { showIf: (s) => s.countdown_target === 'event' }),
    DT('countdown_date', 'Tanggal & jam (WIB)', { showIf: (s) => s.countdown_target === 'custom' }),
    TOG('countdown_seconds', 'Tampilkan detik'),
    IMG('countdown_image', 'Ilustrasi countdown (kiri)'),
    TOG('theme_visible', 'Tampilkan kartu tema'),
    T('theme_title', 'Judul kartu tema'), T('theme_button', 'Tombol kartu tema'),
    URL_('theme_link', 'Link tombol tema'), T('theme_side', 'Teks samping tombol'),
    IMG('theme_image', 'Ilustrasi kartu tema (kanan)'),
  ],
  text: [T('title', 'Judul'), TA('body', 'Isi teks'), IMG('image', 'Gambar'),
    SEL('image_side', 'Posisi gambar', [['right', 'Kanan'], ['left', 'Kiri']]), T('button', 'Teks tombol'), URL_('link', 'Link tombol')],
  cards: [T('title', 'Judul'), T('subtitle', 'Subjudul'),
    LIST('items', 'Kartu', [T('title', 'Judul'), TA('body', 'Isi'), IMG('image', 'Gambar'), URL_('link', 'Link')],
      () => ({ id: uid('i'), title: 'Judul kartu', body: '', image: '', link: '' }),
      { itemTitle: (c) => c.title?.id || c.title || 'Kartu' })],
  event_cta: [EV('event_id', 'Event', { auto: 'Otomatis: event terdekat' }), T('title', 'Judul', { hint: 'Kosongkan untuk nama event' }),
    TA('body', 'Isi teks'), T('button', 'Teks tombol'), SEL('button_target', 'Tombol mengarah ke', TARGET)],
  faq: [T('title', 'Judul'),
    LIST('items', 'Pertanyaan', [T('q', 'Pertanyaan'), TA('a', 'Jawaban')],
      () => ({ id: uid('f'), q: 'Pertanyaan baru', a: '' }), { itemTitle: (c) => c.q?.id || c.q || 'Pertanyaan' })],
  contact: [T('title', 'Judul'), TXT('email', 'Email'), TXT('phone', 'Telepon'), TXT('whatsapp', 'WhatsApp (mis. 0812...)'),
    TXT('instagram', 'Instagram (@akun atau URL)'), TXT('address', 'Alamat'), URL_('maps_url', 'Link Google Maps')],
  gallery: [T('title', 'Judul'), T('subtitle', 'Subjudul'), NUM('limit', 'Jumlah foto'), T('button', 'Tombol "lihat semua"')],
  events: [T('title', 'Judul'), T('subtitle', 'Subjudul')],
};

export const NEW_SECTION = {
  hero: () => ({ kicker: '', title: 'JUDUL', subtitle: '', align: 'left' }),
  upcoming: () => ({ kicker: '', title: 'UPCOMING EVENT!!', subtitle: '', banner: 'STAY TUNE - {date}', button: 'BOOK YOUR SEAT!', button_target: 'register', cards: [] }),
  highlights: () => ({ countdown_visible: true, countdown_title: 'EVENT COUNTDOWN', countdown_side: '', countdown_target: 'featured', theme_visible: true, theme_title: "WHAT'S OUR THEME?", theme_button: 'GET TO KNOW MORE!', theme_link: '/about', theme_side: '' }),
  text: () => ({ title: 'JUDUL', body: 'Isi teks...', image: '', image_side: 'right', button: '', link: '' }),
  cards: () => ({ title: 'JUDUL', subtitle: '', items: [] }),
  event_cta: () => ({ event_id: '', title: '', body: '', button: 'BOOK YOUR SEAT!', button_target: 'register' }),
  faq: () => ({ title: 'FAQs', items: [] }),
  contact: () => ({ title: 'CONTACT US' }),
  gallery: () => ({ title: 'GALLERY', subtitle: '', limit: 8, button: 'SEE ALL PHOTOS' }),
  events: () => ({ title: 'ALL EVENTS', subtitle: '' }),
};

// ---------- input dasar ----------
export function Labeled({ label, hint, children }) {
  return (
    <div>
      {label && <label className={labelCls}>{label}</label>}
      {children}
      {hint && <p className="mt-1 text-[11px] text-gray-500">{hint}</p>}
    </div>
  );
}

export function I18nInput({ label, hint, value, onChange, multiline }) {
  const v = typeof value === 'string' ? { id: value, en: '' } : (value || { id: '', en: '' });
  const set = (lang, x) => onChange({ id: v.id || '', en: v.en || '', [lang]: x });
  const Tag = multiline ? 'textarea' : 'input';
  const cls = multiline ? `${inputCls} h-auto py-2 min-h-[80px]` : inputCls;
  return (
    <Labeled label={label} hint={hint}>
      <div className="grid sm:grid-cols-2 gap-2">
        <Tag className={cls} value={v.id || ''} placeholder="Indonesia" onChange={(e) => set('id', e.target.value)} />
        <Tag className={`${cls} bg-gray-50`} value={v.en || ''} placeholder="English (opsional)" onChange={(e) => set('en', e.target.value)} />
      </div>
    </Labeled>
  );
}

export function ColorInput({ label, value, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(value || '') ? value : '#000000'} onChange={(e) => onChange(e.target.value)}
        className="w-8 h-8 rounded cursor-pointer border border-gray-200 shrink-0" />
      <span className="flex-1 text-gray-700">{label}</span>
      <input value={value || ''} onChange={(e) => onChange(e.target.value)} className="w-24 h-8 px-2 border border-gray-300 rounded text-xs font-mono" />
    </label>
  );
}

export function Toggle({ label, value, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
      <input type="checkbox" className="w-4 h-4" checked={value !== false && !!(value ?? true)} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

// Unggah gambar / font ke /api/site/assets, atau tempel URL.
export function AssetInput({ label, hint, value, onChange, kind = 'image' }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      let upload = file;
      if (kind === 'image' && /^image\/(jpeg|png|webp)$/.test(file.type)) {
        upload = await compressImage(file, { maxWidth: 1920, maxHeight: 1920, quality: 0.85, maxSizeMB: 1.5 }).catch(() => file);
      }
      const fd = new FormData();
      fd.append('kind', kind);
      fd.append('file', upload, upload.name || file.name);
      const res = await api.post('/site/assets', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      onChange(`asset:${res.data.data.id}`);
      toast.success(kind === 'font' ? 'Font diunggah' : 'Gambar diunggah');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengunggah');
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = '';
    }
  };
  const url = assetUrl(value);
  return (
    <Labeled label={label} hint={hint}>
      <div className="flex items-center gap-2">
        {kind === 'image' && (
          <div className="w-14 h-10 rounded border border-gray-200 bg-gray-100 overflow-hidden shrink-0">
            {url && <img src={url} alt="" className="w-full h-full object-cover" />}
          </div>
        )}
        <input className={inputCls} value={value || ''} placeholder={kind === 'font' ? 'Unggah file font' : 'Unggah, atau tempel URL gambar'}
          onChange={(e) => onChange(e.target.value)} readOnly={kind === 'font'} />
        <input ref={ref} type="file" className="hidden"
          accept={kind === 'font' ? '.woff2,.woff,.ttf,.otf' : 'image/png,image/jpeg,image/webp,image/gif'}
          onChange={(e) => pick(e.target.files?.[0])} />
        <button type="button" onClick={() => ref.current?.click()} disabled={busy}
          className="h-9 px-3 rounded-lg bg-[#002B5C] text-white text-xs font-semibold shrink-0 disabled:opacity-50">
          {busy ? '...' : 'Unggah'}
        </button>
        {value && <button type="button" onClick={() => onChange('')} className="h-9 px-2 text-xs text-red-600 shrink-0">Hapus</button>}
      </div>
    </Labeled>
  );
}

const wibValue = (v) => (v ? String(v).slice(0, 16) : '');

// Satu field menurut definisinya.
export function Field({ f, obj, onChange, events }) {
  if (f.showIf && !f.showIf(obj)) return null;
  const v = obj[f.k];
  const set = (x) => onChange({ ...obj, [f.k]: x });
  switch (f.kind) {
    case 'i18n': return <I18nInput label={f.label} hint={f.hint} value={v} onChange={set} multiline={f.multiline} />;
    case 'text': case 'url':
      return <Labeled label={f.label} hint={f.hint || (f.kind === 'url' ? 'Contoh: /about, /help, https://…' : '')}><input className={inputCls} value={v || ''} onChange={(e) => set(e.target.value)} /></Labeled>;
    case 'number':
      return <Labeled label={f.label}><input type="number" min="1" max="60" className={inputCls} value={v ?? ''} onChange={(e) => set(Number(e.target.value) || '')} /></Labeled>;
    case 'datetime':
      return <Labeled label={f.label}><input type="datetime-local" className={inputCls} value={wibValue(v)} onChange={(e) => set(e.target.value ? `${e.target.value}:00+07:00` : '')} /></Labeled>;
    case 'select':
      return <Labeled label={f.label}><select className={inputCls} value={v || f.options[0][0]} onChange={(e) => set(e.target.value)}>{f.options.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</select></Labeled>;
    case 'toggle': return <Toggle label={f.label} value={f.k === 'featured' ? !!v : v} onChange={set} />;
    case 'image': return <AssetInput label={f.label} hint={f.hint} value={v} onChange={set} />;
    case 'event':
      return (
        <Labeled label={f.label}>
          <select className={inputCls} value={v || ''} onChange={(e) => set(e.target.value)}>
            <option value="">{f.auto || '— pilih event —'}</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.name_id}{e.is_active ? '' : ' (nonaktif)'}</option>)}
          </select>
        </Labeled>
      );
    case 'list': return <ListEditor f={f} items={Array.isArray(v) ? v : []} onChange={set} events={events} />;
    default: return null;
  }
}

export function FieldGroup({ fields, obj, onChange, events }) {
  return (
    <div className="space-y-3">
      {fields.map((f) => <Field key={f.k} f={f} obj={obj} onChange={onChange} events={events} />)}
    </div>
  );
}

export function move(list, i, d) {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function RowButtons({ onUp, onDown, onDelete, extra }) {
  const b = 'w-7 h-7 rounded border border-gray-200 text-xs hover:bg-gray-100 disabled:opacity-30';
  return (
    <div className="flex items-center gap-1 shrink-0">
      {extra}
      <button type="button" className={b} onClick={onUp} disabled={!onUp} title="Naik">↑</button>
      <button type="button" className={b} onClick={onDown} disabled={!onDown} title="Turun">↓</button>
      {onDelete && <button type="button" className={`${b} text-red-600`} onClick={onDelete} title="Hapus">✕</button>}
    </div>
  );
}

function ListEditor({ f, items, onChange, events }) {
  const [open, setOpen] = useState(-1);
  const title = (c, i) => {
    const t = f.itemTitle ? f.itemTitle(c, events) : '';
    return typeof t === 'object' ? (t?.id || `Item ${i + 1}`) : (t || `Item ${i + 1}`);
  };
  return (
    <div>
      <label className={labelCls}>{f.label}</label>
      <div className="space-y-2">
        {items.map((it, i) => (
          <div key={it.id || i} className="border border-gray-200 rounded-lg bg-gray-50">
            <div className="flex items-center gap-2 px-3 py-2">
              <button type="button" className="flex-1 text-left text-sm font-medium truncate" onClick={() => setOpen(open === i ? -1 : i)}>
                {open === i ? '▾' : '▸'} {title(it, i)}
              </button>
              <RowButtons
                onUp={i > 0 ? () => onChange(move(items, i, -1)) : null}
                onDown={i < items.length - 1 ? () => onChange(move(items, i, 1)) : null}
                onDelete={() => { if (window.confirm('Hapus item ini?')) onChange(items.filter((_, j) => j !== i)); }}
              />
            </div>
            {open === i && (
              <div className="px-3 pb-3">
                <FieldGroup fields={f.fields} obj={it} events={events}
                  onChange={(nv) => {
                    let next = items.map((x, j) => (j === i ? nv : x));
                    // Hanya satu kartu "featured".
                    if (nv.featured && !it.featured) next = next.map((x, j) => (j === i ? x : { ...x, featured: false }));
                    onChange(next);
                  }} />
              </div>
            )}
          </div>
        ))}
      </div>
      <button type="button" onClick={() => { onChange([...items, f.make()]); setOpen(items.length); }}
        className="mt-2 text-xs font-semibold text-blue-700 hover:underline">+ Tambah</button>
    </div>
  );
}
