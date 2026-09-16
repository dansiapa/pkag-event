import { useState, useEffect } from 'react';
import { Card, Button, Input, Textarea, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

const defaultSettings = {
  site_name: { id: '', en: '' },
  browser_title: { id: '', en: '' },
  site_tagline: { id: '', en: '' },
  hero_badge: { id: '', en: '' },
  hero_title: { id: '', en: '' },
  hero_subtitle: { id: '', en: '' },
  hero_cta_primary: { id: '', en: '' },
  hero_cta_secondary: { id: '', en: '' },
  stats_events_label: { id: '', en: '' },
  stats_participants_label: { id: '', en: '' },
  stats_participants_count: { id: '', en: '' },
  stats_locations_label: { id: '', en: '' },
  stats_locations_count: { id: '', en: '' },
  about_title: { id: '', en: '' },
  about_description: { id: '', en: '' },
  cta_title: { id: '', en: '' },
  cta_subtitle: { id: '', en: '' },
  cta_button: { id: '', en: '' },
  footer_description: { id: '', en: '' },
  footer_copyright: { id: '', en: '' },
  contact_email: { id: '', en: '' },
  contact_phone: { id: '', en: '' },
  contact_address: { id: '', en: '' },
  social_instagram: { id: '', en: '' },
  social_youtube: { id: '', en: '' },
  theme: { id: 'default', en: '' },
};

// Normalisasi nilai dari API: string (theme) tetap didukung
const normalize = (value) => {
  if (value === undefined || value === null) return { id: '', en: '' };
  if (typeof value === 'string') return { id: value, en: value };
  return { id: value.id || '', en: value.en || '' };
};

// Komponen stabil (didefinisikan di luar render) supaya input tidak kehilangan fokus
function Field({ label, k, textarea, rows = 3, settings, handleChange }) {
  const valueId = settings[k]?.id || '';
  const valueEn = settings[k]?.en || '';
  return (
    <div className="grid md:grid-cols-2 gap-4">
      {textarea ? (
        <>
          <Textarea label={label + ' (ID)'} value={valueId} onChange={e => handleChange(k, 'id', e.target.value)} rows={rows} />
          <Textarea label={label + ' (EN)'} value={valueEn} onChange={e => handleChange(k, 'en', e.target.value)} rows={rows} />
        </>
      ) : (
        <>
          <Input label={label + ' (ID)'} value={valueId} onChange={e => handleChange(k, 'id', e.target.value)} />
          <Input label={label + ' (EN)'} value={valueEn} onChange={e => handleChange(k, 'en', e.target.value)} />
        </>
      )}
    </div>
  );
}

function Single({ label, k, settings, handleChange }) {
  return (
    <Input
      label={label}
      value={settings[k]?.id || ''}
      onChange={e => { handleChange(k, 'id', e.target.value); handleChange(k, 'en', e.target.value); }}
    />
  );
}

export default function AdminSettings() {
  const [settings, setSettings] = useState(defaultSettings);
  const [saved, setSaved] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('site');

  const loadSettings = () =>
    api.get('/settings').then(res => {
      const data = res.data.data || {};
      const merged = { ...defaultSettings };
      Object.keys(merged).forEach(key => { merged[key] = normalize(data[key]); });
      setSettings(merged);
      // Simpan snapshot nilai tersimpan untuk deteksi perubahan
      const snapshot = {};
      Object.keys(merged).forEach(key => {
        const v = data[key];
        snapshot[key] = typeof v === 'string' ? v : JSON.stringify({ id: v?.id ?? '', en: v?.en ?? '' });
      });
      setSaved(snapshot);
    }).catch(() => toast.error('Gagal memuat')).finally(() => setLoading(false));

  useEffect(() => { loadSettings(); }, []);

  const handleChange = (key, lang, value) => {
    setSettings(s => ({ ...s, [key]: { ...s[key], [lang]: value } }));
  };

  // Hanya kirim setting yang benar-benar berubah agar tidak menimpa data lain dengan kosong
  const changedKeys = Object.keys(settings).filter(key => {
    const cur = settings[key];
    const before = saved[key];
    const now = key === 'theme'
      ? (cur?.id || 'default')
      : JSON.stringify({ id: cur?.id ?? '', en: cur?.en ?? '' });
    return before === undefined || before !== now;
  });

  const handleSave = async () => {
    if (changedKeys.length === 0) { toast.success('Tidak ada perubahan'); return; }
    setSaving(true);
    try {
      const payload = {};
      changedKeys.forEach(key => {
        payload[key] = key === 'theme'
          ? { id: settings[key]?.id || 'default' }
          : { id: settings[key]?.id ?? '', en: settings[key]?.en ?? '' };
      });
      await api.put('/settings', payload);
      toast.success('Tersimpan');
      await loadSettings();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan');
    }
    finally { setSaving(false); }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  const tabs = [
    { id: 'site', label: 'Info Situs' },
    { id: 'hero', label: 'Hero' },
    { id: 'stats', label: 'Statistik' },
    { id: 'about', label: 'Tentang' },
    { id: 'footer', label: 'Footer' },
  ];

  return (
    <div className="animate-in">
      <div className="flex items-center justify-between mb-6">
        <div><h1 className="text-2xl font-bold text-slate-900">Pengaturan</h1>
        <p className="text-slate-500 text-sm mt-1">Kelola konten website</p></div>
        <Button onClick={handleSave} loading={saving}>{saving ? 'Menyimpan...' : 'Simpan'}</Button>
      </div>
      <div className="flex gap-1 mb-6 overflow-x-auto pb-2">
        {tabs.map(t => (<button key={t.id} onClick={() => setActiveTab(t.id)}
          className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${activeTab === t.id ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'}`}>{t.label}</button>))}
      </div>
      <Card className="p-6">
        {activeTab === 'site' && <div className="space-y-4"><h2 className="text-lg font-semibold text-slate-900 mb-4">Informasi Situs</h2>
          <Field settings={settings} handleChange={handleChange} label="Nama Situs" k="site_name" />
          <Field settings={settings} handleChange={handleChange} label="Judul Tab Browser" k="browser_title" />
          <Field settings={settings} handleChange={handleChange} label="Tagline" k="site_tagline" /></div>}
        {activeTab === 'hero' && <div className="space-y-4"><h2 className="text-lg font-semibold text-slate-900 mb-4">Hero Section</h2>
          <Field settings={settings} handleChange={handleChange} label="Badge" k="hero_badge" /><Field settings={settings} handleChange={handleChange} label="Judul" k="hero_title" /><Field settings={settings} handleChange={handleChange} label="Subjudul" k="hero_subtitle" textarea rows={2} />
          <Field settings={settings} handleChange={handleChange} label="Tombol Utama" k="hero_cta_primary" /><Field settings={settings} handleChange={handleChange} label="Tombol Sekunder" k="hero_cta_secondary" /></div>}
        {activeTab === 'stats' && <div className="space-y-4"><h2 className="text-lg font-semibold text-slate-900 mb-4">Statistik</h2>
          <Field settings={settings} handleChange={handleChange} label="Label Event" k="stats_events_label" /><Field settings={settings} handleChange={handleChange} label="Label Peserta" k="stats_participants_label" />
          <Single settings={settings} handleChange={handleChange} label="Jumlah Peserta" k="stats_participants_count" /><Field settings={settings} handleChange={handleChange} label="Label Lokasi" k="stats_locations_label" />
          <Single settings={settings} handleChange={handleChange} label="Jumlah Lokasi" k="stats_locations_count" /></div>}
        {activeTab === 'about' && <div className="space-y-4"><h2 className="text-lg font-semibold text-slate-900 mb-4">Tentang & CTA</h2>
          <Field settings={settings} handleChange={handleChange} label="Judul" k="about_title" /><Field settings={settings} handleChange={handleChange} label="Deskripsi" k="about_description" textarea rows={4} />
          <Field settings={settings} handleChange={handleChange} label="CTA Judul" k="cta_title" /><Field settings={settings} handleChange={handleChange} label="CTA Subjudul" k="cta_subtitle" textarea rows={2} /><Field settings={settings} handleChange={handleChange} label="CTA Tombol" k="cta_button" /></div>}
        {activeTab === 'footer' && <div className="space-y-4"><h2 className="text-lg font-semibold text-slate-900 mb-4">Footer & Kontak</h2>
          <Field settings={settings} handleChange={handleChange} label="Deskripsi" k="footer_description" textarea rows={2} /><Field settings={settings} handleChange={handleChange} label="Copyright" k="footer_copyright" />
          <div className="border-t pt-4 mt-4"><h3 className="font-medium text-slate-900 mb-3">Kontak</h3>
          <Single settings={settings} handleChange={handleChange} label="Email" k="contact_email" /><div className="mt-3"><Single settings={settings} handleChange={handleChange} label="Telepon" k="contact_phone" /></div>
          <div className="mt-3"><Single settings={settings} handleChange={handleChange} label="Alamat" k="contact_address" /></div>
          <div className="mt-3"><Single settings={settings} handleChange={handleChange} label="Instagram URL" k="social_instagram" /></div>
          <div className="mt-3"><Single settings={settings} handleChange={handleChange} label="YouTube URL" k="social_youtube" /></div></div></div>}
      </Card>
    </div>
  );
}
