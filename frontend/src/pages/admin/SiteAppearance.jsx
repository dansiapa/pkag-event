import { useEffect, useMemo, useState } from 'react';
import { Card, Button, Loading, toast } from '../../components/ui';
import api from '../../utils/api';
import { DEFAULT_SITE, FONT_CATALOG, SECTION_TYPES, PAGE_LABELS } from '../../site/defaults';
import { deepMerge, uid } from '../../site/helpers';
import { PREVIEW_KEY, useSiteStore } from '../../site/useSite';
import {
  SECTION_FIELDS, NEW_SECTION, FieldGroup, I18nInput, ColorInput, Toggle, AssetInput, Labeled, RowButtons, move,
} from '../../site/editor';

const TABS = [
  ['style', 'Font & Warna'],
  ['menu', 'Menu & Footer'],
  ['home', 'Beranda'],
  ['about', 'Get to Know PKAG'],
  ['help', 'Help & Support'],
  ['gallery', 'Galeri'],
  ['booking', 'Halaman Booking'],
];

const FONT_SLOTS = [
  ['heading', 'Font menu, judul kartu, label & tombol', 'Desain: Bryndan Write'],
  ['display', 'Font judul besar & countdown', 'Desain: DO Sans'],
  ['body', 'Font isi teks & input', 'Desain: Poppins'],
];

const COLOR_LABELS = {
  text: 'Teks utama', muted: 'Teks redup (judul kartu samping)', button: 'Tombol gelap / pill countdown', buttonText: 'Teks tombol gelap',
  pill: 'Tombol terang (BOOK YOUR SEAT!)', pillText: 'Teks tombol terang', accent: 'Coretan / aksen', nav: 'Latar menu atas',
  navActive: 'Menu aktif', card: 'Latar kartu', featured: 'Latar kartu utama', featuredBorder: 'Garis tepi kartu', input: 'Latar input form',
};

const inputCls = 'w-full h-9 px-3 bg-white border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500';

function FontSlot({ slot, label, note, value, onChange }) {
  const f = value || {};
  const inCatalog = FONT_CATALOG.some((x) => x.family === f.family);
  return (
    <div className="border border-gray-200 rounded-lg p-4 space-y-3">
      <div>
        <p className="font-semibold text-sm">{label}</p>
        <p className="text-xs text-gray-500">{note}</p>
      </div>
      <div className="flex gap-4 text-sm">
        <label className="flex items-center gap-1.5"><input type="radio" checked={f.source !== 'upload'} onChange={() => onChange({ ...f, source: 'google' })} /> Google Fonts (gratis)</label>
        <label className="flex items-center gap-1.5"><input type="radio" checked={f.source === 'upload'} onChange={() => onChange({ ...f, source: 'upload' })} /> Unggah file font</label>
      </div>
      {f.source === 'upload' ? (
        <AssetInput kind="font" label="File font (.woff2 / .woff / .ttf / .otf, maks. 1,5 MB)" value={f.asset} onChange={(asset) => onChange({ ...f, asset })}
          hint="Pastikan lisensi font mengizinkan pemakaian di website (web-font license)." />
      ) : (
        <div className="grid sm:grid-cols-2 gap-2">
          <Labeled label="Pilih font">
            <select className={inputCls} value={inCatalog ? f.family : '__custom'} onChange={(e) => onChange({ ...f, family: e.target.value === '__custom' ? '' : e.target.value })}>
              {FONT_CATALOG.map((x) => <option key={x.family} value={x.family}>{x.family} — {x.note}</option>)}
              <option value="__custom">Lainnya (ketik nama)…</option>
            </select>
          </Labeled>
          <Labeled label="Nama Google Font" hint="Nama persis seperti di fonts.google.com">
            <input className={inputCls} value={f.family || ''} onChange={(e) => onChange({ ...f, family: e.target.value })} />
          </Labeled>
        </div>
      )}
      <p className="text-2xl text-gray-800 truncate" style={{ fontFamily: `var(--site-font-${slot})` }}>UPCOMING EVENT!! Book your seat 0123</p>
    </div>
  );
}

function SectionsEditor({ sections, onChange, events }) {
  const [open, setOpen] = useState(null);
  const [addType, setAddType] = useState('text');
  const titleOf = (s) => {
    const t = s.title;
    return (typeof t === 'object' ? t?.id : t) || '';
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">Atur urutan dengan ↑ ↓, sembunyikan dengan centang “Tampil”, klik judul untuk mengubah isi.</p>
      {sections.map((s, i) => (
        <Card key={s.id} className={`p-0 overflow-hidden ${s.visible === false ? 'opacity-60' : ''}`}>
          <div className="flex items-center gap-3 px-4 py-3">
            <button type="button" className="flex-1 text-left min-w-0" onClick={() => setOpen(open === s.id ? null : s.id)}>
              <span className="text-xs font-semibold uppercase text-blue-700">{SECTION_TYPES[s.type] || s.type}</span>
              <span className="block font-medium truncate">{open === s.id ? '▾' : '▸'} {titleOf(s) || '(tanpa judul)'}</span>
            </button>
            <RowButtons
              extra={<label className="flex items-center gap-1 text-xs mr-2"><input type="checkbox" checked={s.visible !== false}
                onChange={(e) => onChange(sections.map((x) => (x.id === s.id ? { ...x, visible: e.target.checked } : x)))} /> Tampil</label>}
              onUp={i > 0 ? () => onChange(move(sections, i, -1)) : null}
              onDown={i < sections.length - 1 ? () => onChange(move(sections, i, 1)) : null}
              onDelete={() => { if (window.confirm('Hapus section ini?')) onChange(sections.filter((x) => x.id !== s.id)); }}
            />
          </div>
          {open === s.id && (
            <div className="px-4 pb-4 border-t border-gray-100 pt-4">
              <FieldGroup fields={SECTION_FIELDS[s.type] || []} obj={s} events={events}
                onChange={(nv) => onChange(sections.map((x) => (x.id === s.id ? nv : x)))} />
            </div>
          )}
        </Card>
      ))}
      <div className="flex items-center gap-2">
        <select className="h-9 px-3 border border-gray-300 rounded-lg text-sm" value={addType} onChange={(e) => setAddType(e.target.value)}>
          {Object.entries(SECTION_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <Button size="sm" variant="secondary" onClick={() => {
          const s = { id: uid('sec'), type: addType, visible: true, ...NEW_SECTION[addType]() };
          onChange([...sections, s]);
          setOpen(s.id);
        }}>+ Tambah section</Button>
      </div>
    </div>
  );
}

function BookingEditor({ booking, onChange, events }) {
  const [eventId, setEventId] = useState('');
  const per = (eventId && booking.events?.[eventId]) || {};
  const setPer = (nv) => onChange({ ...booking, events: { ...(booking.events || {}), [eventId]: nv } });
  const setFlow = (patch) => onChange({ ...booking, flow: { ...(booking.flow || {}), ...patch } });
  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <Card className="p-6 space-y-3">
        <h2 className="font-semibold">Teks halaman booking (semua event)</h2>
        <I18nInput label="Teks kecil di atas judul" hint="{event} = nama event" value={booking.kicker} onChange={(v) => onChange({ ...booking, kicker: v })} />
        <I18nInput label="Judul" value={booking.title} onChange={(v) => onChange({ ...booking, title: v })} />
        <I18nInput label="Subjudul" value={booking.subtitle} onChange={(v) => onChange({ ...booking, subtitle: v })} />
        <I18nInput label="Judul kotak informasi" value={booking.info_title} onChange={(v) => onChange({ ...booking, info_title: v })} />
        <I18nInput multiline label="Informasi tiket bawaan" value={booking.info} onChange={(v) => onChange({ ...booking, info: v })} />
        <I18nInput label="Tombol submit" value={booking.submit} onChange={(v) => onChange({ ...booking, submit: v })} />
        <div className="border border-gray-200 rounded-lg p-3 space-y-2 bg-gray-50">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-gray-600">Pop-up alur tiket</p>
            <Toggle label="Aktif" value={booking.flow?.enabled !== false} onChange={(v) => setFlow({ enabled: v })} />
          </div>
          <p className="text-xs text-gray-500">
            Muncul saat halaman booking dibuka. Tombol lanjut baru tampil setelah isi digulir sampai bawah.
            Saat aktif, centang lama "Understood the ticket flow" otomatis disembunyikan.
          </p>
          <I18nInput label="Judul" value={booking.flow?.title} onChange={(v) => setFlow({ title: v })} />
          <I18nInput multiline label="Isi alur tiket (semua event)" hint="Baris baru dipertahankan" value={booking.flow?.body} onChange={(v) => setFlow({ body: v })} />
          <I18nInput label="Petunjuk gulir" value={booking.flow?.scroll_hint} onChange={(v) => setFlow({ scroll_hint: v })} />
          <I18nInput label="Tombol lanjut" value={booking.flow?.button} onChange={(v) => setFlow({ button: v })} />
          <I18nInput label="Link untuk membuka lagi" value={booking.flow?.reopen} onChange={(v) => setFlow({ reopen: v })} />
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-600 mb-1">Centang persetujuan (wajib dicentang sebelum submit)</p>
          <div className="space-y-2">
            {(booking.consents || []).map((c, i, arr) => (
              <div key={c.id || i} className="border border-gray-200 rounded-lg p-3 space-y-2 bg-gray-50">
                <div className="flex items-center justify-between">
                  <Toggle label="Tampil" value={c.visible} onChange={(v) => onChange({ ...booking, consents: arr.map((x, j) => (j === i ? { ...x, visible: v } : x)) })} />
                  <RowButtons
                    onUp={i > 0 ? () => onChange({ ...booking, consents: move(arr, i, -1) }) : null}
                    onDown={i < arr.length - 1 ? () => onChange({ ...booking, consents: move(arr, i, 1) }) : null}
                    onDelete={() => onChange({ ...booking, consents: arr.filter((_, j) => j !== i) })} />
                </div>
                <I18nInput label="Teks" value={c.label} onChange={(v) => onChange({ ...booking, consents: arr.map((x, j) => (j === i ? { ...x, label: v } : x)) })} />
                <Labeled label="Link (opsional)" hint="Mis. /help atau URL kebijakan privasi">
                  <input className={inputCls} value={c.link || ''} onChange={(e) => onChange({ ...booking, consents: arr.map((x, j) => (j === i ? { ...x, link: e.target.value } : x)) })} />
                </Labeled>
              </div>
            ))}
          </div>
          <button type="button" className="mt-2 text-xs font-semibold text-blue-700 hover:underline"
            onClick={() => onChange({ ...booking, consents: [...(booking.consents || []), { id: uid('consent'), label: 'Persetujuan baru', link: '', visible: true }] })}>
            + Tambah persetujuan
          </button>
        </div>
      </Card>
      <Card className="p-6 space-y-3">
        <h2 className="font-semibold">Pengaturan per event</h2>
        <Labeled label="Pilih event">
          <select className={inputCls} value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">— pilih event —</option>
            {events.map((e) => <option key={e.id} value={String(e.id)}>{e.name_id}</option>)}
          </select>
        </Labeled>
        {eventId ? (
          <>
            <AssetInput label="Video / foto di kiri form" value={per.media_url} onChange={(v) => setPer({ ...per, media_url: v })}
              hint="Unggah foto, atau tempel link YouTube / Vimeo / file .mp4. Kosong = poster event." />
            <I18nInput multiline label="Dress code" value={per.dress_code} onChange={(v) => setPer({ ...per, dress_code: v })} />
            <I18nInput multiline label="Informasi tiket (khusus event ini)" value={per.info} onChange={(v) => setPer({ ...per, info: v })} />
            <I18nInput multiline label="Isi pop-up alur tiket (khusus event ini)" hint="Kosong = pakai isi untuk semua event" value={per.flow_body} onChange={(v) => setPer({ ...per, flow_body: v })} />
            <p className="text-xs text-gray-500">Tanggal, jam, lokasi & link Google Maps diambil dari data event (menu Event).</p>
          </>
        ) : <p className="text-sm text-gray-500">Pilih event untuk mengatur media, dress code, dan informasi tiketnya.</p>}
      </Card>
    </div>
  );
}

export default function SiteAppearance() {
  const [site, setSite] = useState(DEFAULT_SITE);
  const [savedJson, setSavedJson] = useState('');
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('style');
  const reloadPublic = useSiteStore((s) => s.load);

  useEffect(() => {
    Promise.all([api.get('/site/config'), api.get('/events/admin/all').catch(() => ({ data: { data: [] } }))])
      .then(([c, e]) => {
        const merged = deepMerge(DEFAULT_SITE, c.data.data?.config || {});
        setSite(merged);
        setSavedJson(JSON.stringify(merged));
        setEvents(e.data.data || []);
      })
      .catch(() => toast.error('Gagal memuat pengaturan tampilan'))
      .finally(() => setLoading(false));
  }, []);

  const dirty = useMemo(() => savedJson && JSON.stringify(site) !== savedJson, [site, savedJson]);

  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (key, value) => setSite((s) => ({ ...s, [key]: value }));
  const setPage = (page, sections) => setSite((s) => ({ ...s, pages: { ...s.pages, [page]: { ...(s.pages?.[page] || {}), sections } } }));

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/site/config', { config: site });
      setSavedJson(JSON.stringify(site));
      reloadPublic(true);
      toast.success('Tampilan website disimpan');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const preview = () => {
    try {
      localStorage.setItem(PREVIEW_KEY, JSON.stringify(site));
    } catch {
      toast.error('Browser menolak menyimpan pratinjau');
      return;
    }
    const path = { home: '/', about: '/about', help: '/help', gallery: '/gallery' }[tab] || '/';
    window.open(`${path}?preview=1`, '_blank', 'noopener');
  };

  const resetTab = () => {
    if (!window.confirm('Kembalikan isi tab ini ke bawaan desain? (Belum tersimpan sampai klik Simpan)')) return;
    if (tab === 'style') setSite((s) => ({ ...s, fonts: DEFAULT_SITE.fonts, colors: DEFAULT_SITE.colors, background: DEFAULT_SITE.background }));
    else if (tab === 'menu') setSite((s) => ({ ...s, nav: DEFAULT_SITE.nav, footer: DEFAULT_SITE.footer }));
    else if (tab === 'booking') set('booking', DEFAULT_SITE.booking);
    else setPage(tab, DEFAULT_SITE.pages[tab].sections);
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  const bg = site.background || {};
  const fontVars = Object.fromEntries(['heading', 'display', 'body'].map((k) => {
    const f = site.fonts?.[k] || {};
    const fam = f.source === 'upload' && f.asset ? `"site-font-${f.asset.replace(/^asset:/, '')}"` : `"${f.family}"`;
    return [`--site-font-${k}`, `${fam}, cursive`];
  }));

  return (
    <div className="animate-in" style={fontVars}>
      <FontLoader fonts={site.fonts} />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold">Tampilan Website</h1>
          <p className="text-sm text-gray-500">Font, warna, menu, serta isi & urutan section halaman publik.</p>
        </div>
        <div className="flex items-center gap-2">
          {dirty && <span className="text-xs text-amber-600 font-semibold">Belum disimpan</span>}
          <Button variant="ghost" size="sm" onClick={resetTab}>Reset tab ke bawaan</Button>
          <Button variant="secondary" onClick={preview}>Pratinjau</Button>
          <Button onClick={save} loading={saving} disabled={!dirty}>Simpan</Button>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-gray-200 mb-6">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px ${tab === k ? 'border-[#002B5C] text-[#002B5C]' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'style' && (
        <div className="grid xl:grid-cols-2 gap-6">
          <Card className="p-6 space-y-4">
            <h2 className="font-semibold">Font</h2>
            <p className="text-xs text-gray-500">
              Font desain Canva (Bryndan Write, DO Sans) berlisensi khusus Canva, jadi bawaannya memakai font Google yang mirip.
              Bila panitia membeli lisensi web-font, unggah file-nya di sini.
            </p>
            {FONT_SLOTS.map(([k, label, note]) => (
              <FontSlot key={k} slot={k} label={label} note={note} value={site.fonts?.[k]}
                onChange={(v) => set('fonts', { ...site.fonts, [k]: v })} />
            ))}
          </Card>
          <div className="space-y-6">
            <Card className="p-6">
              <h2 className="font-semibold mb-3">Warna</h2>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
                {Object.entries(COLOR_LABELS).map(([k, l]) => (
                  <ColorInput key={k} label={l} value={site.colors?.[k]} onChange={(v) => set('colors', { ...site.colors, [k]: v })} />
                ))}
              </div>
            </Card>
            <Card className="p-6 space-y-3">
              <h2 className="font-semibold">Latar belakang</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[['swirl', 'Pita melengkung'], ['gradient', 'Gradasi'], ['solid', 'Warna polos'], ['image', 'Gambar']].map(([k, l]) => (
                  <button key={k} type="button" onClick={() => set('background', { ...bg, type: k })}
                    className={`rounded-lg border-2 px-3 py-2 text-sm ${bg.type === k ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>{l}</button>
                ))}
              </div>
              {bg.type === 'gradient' && (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <ColorInput key={i} label={`Warna gradasi ${i + 1}`} value={bg.gradient?.[i]}
                      onChange={(v) => { const g = [...(bg.gradient || [])]; g[i] = v; set('background', { ...bg, gradient: g }); }} />
                  ))}
                </div>
              )}
              {(bg.type === 'solid' || bg.type === 'swirl') && (
                <ColorInput label="Warna dasar" value={bg.solid} onChange={(v) => set('background', { ...bg, solid: v })} />
              )}
              {bg.type === 'swirl' && (
                <ColorInput label="Warna pita" value={bg.swirl} onChange={(v) => set('background', { ...bg, swirl: v })} />
              )}
              {bg.type === 'image' && (
                <AssetInput label="Gambar latar" value={bg.image} onChange={(v) => set('background', { ...bg, image: v })} />
              )}
              <Labeled label={`Lapisan putih transparan: ${Number(bg.overlay) || 0}%`} hint="Mencerahkan latar agar teks lebih terbaca">
                <input type="range" min="0" max="80" value={Number(bg.overlay) || 0} className="w-full"
                  onChange={(e) => set('background', { ...bg, overlay: Number(e.target.value) })} />
              </Labeled>
              <Labeled label="Animasi">
                <select className={inputCls} value={bg.animation || 'none'} onChange={(e) => set('background', { ...bg, animation: e.target.value })}>
                  <option value="none">Tanpa animasi</option>
                  <option value="snow">Salju (Natal)</option>
                  <option value="confetti">Confetti</option>
                  <option value="fireworks">Kembang api</option>
                </select>
              </Labeled>
              <Toggle label="Tampilkan coretan kuning di judul" value={bg.doodles} onChange={(v) => set('background', { ...bg, doodles: v })} />
            </Card>
          </div>
        </div>
      )}

      {tab === 'menu' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="p-6 space-y-3">
            <h2 className="font-semibold">Menu atas</h2>
            <AssetInput label="Logo (kosong = logo PKAG bawaan)" value={site.nav?.logo} onChange={(v) => set('nav', { ...site.nav, logo: v })} />
            <Toggle label="Tampilkan pilihan bahasa (ID/EN)" value={site.nav?.show_language} onChange={(v) => set('nav', { ...site.nav, show_language: v })} />
            {(site.nav?.items || []).map((it, i, arr) => {
              const setItems = (items) => set('nav', { ...site.nav, items });
              return (
                <div key={it.id || i} className="border border-gray-200 rounded-lg p-3 space-y-2 bg-gray-50">
                  <div className="flex items-center justify-between">
                    <Toggle label="Tampil" value={it.visible} onChange={(v) => setItems(arr.map((x, j) => (j === i ? { ...x, visible: v } : x)))} />
                    <RowButtons
                      onUp={i > 0 ? () => setItems(move(arr, i, -1)) : null}
                      onDown={i < arr.length - 1 ? () => setItems(move(arr, i, 1)) : null}
                      onDelete={() => { if (window.confirm('Hapus menu ini?')) setItems(arr.filter((_, j) => j !== i)); }} />
                  </div>
                  <I18nInput label="Label" value={it.label} onChange={(v) => setItems(arr.map((x, j) => (j === i ? { ...x, label: v } : x)))} />
                  <Labeled label="Link" hint="/ = Beranda, /gallery, /about, /help, /events, atau URL https://…">
                    <input className={inputCls} value={it.to || ''} onChange={(e) => setItems(arr.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
                  </Labeled>
                </div>
              );
            })}
            <button type="button" className="text-xs font-semibold text-blue-700 hover:underline"
              onClick={() => set('nav', { ...site.nav, items: [...(site.nav?.items || []), { id: uid('nav'), label: 'Menu baru', to: '/', visible: true }] })}>
              + Tambah menu
            </button>
          </Card>
          <Card className="p-6 space-y-3 self-start">
            <h2 className="font-semibold">Footer</h2>
            <Toggle label="Tampilkan footer" value={site.footer?.visible} onChange={(v) => set('footer', { ...site.footer, visible: v })} />
            <I18nInput label="Teks footer" value={site.footer?.text} onChange={(v) => set('footer', { ...site.footer, text: v })} />
          </Card>
        </div>
      )}

      {['home', 'about', 'help', 'gallery'].includes(tab) && (
        <div className="max-w-4xl">
          <h2 className="font-semibold mb-2">{PAGE_LABELS[tab]}</h2>
          {tab === 'gallery' && <p className="text-sm text-gray-500 mb-3">Grid semua foto galeri selalu tampil di bawah section-section ini.</p>}
          <SectionsEditor sections={site.pages?.[tab]?.sections || []} onChange={(s) => setPage(tab, s)} events={events} />
        </div>
      )}

      {tab === 'booking' && <BookingEditor booking={site.booking || {}} onChange={(v) => set('booking', v)} events={events} />}
    </div>
  );
}

// Muat font pilihan supaya contoh di editor tampil dengan font tersebut.
function FontLoader({ fonts }) {
  const google = [...new Set(Object.values(fonts || {}).filter((f) => f?.source !== 'upload' && f?.family).map((f) => f.family))];
  const uploads = Object.values(fonts || {}).filter((f) => f?.source === 'upload' && f.asset);
  const href = google.length
    ? `https://fonts.googleapis.com/css2?${google.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;700`).join('&')}&display=swap`
    : '';
  return (
    <>
      {href && <link rel="stylesheet" href={href} />}
      {uploads.length > 0 && (
        <style>{uploads.map((f) => `@font-face{font-family:"site-font-${f.asset.replace(/^asset:/, '')}";src:url("${api.defaults.baseURL}/site/assets/${f.asset.replace(/^asset:/, '')}");}`).join('\n')}</style>
      )}
    </>
  );
}
