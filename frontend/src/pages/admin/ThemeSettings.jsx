import { useState, useEffect } from 'react';
import { Card, Button, Loading, toast } from '../../components/ui';
import { SnowfallAnimation, ConfettiAnimation, FireworksAnimation } from '../../components/ThemeAnimations';
import { themePresets, defaultColors, colorLabels, animationOptions } from '../../components/ThemeConfig';
import api from '../../utils/api';

export default function ThemeSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState('preset');
  const [preset, setPreset] = useState('default');
  const [colors, setColors] = useState({ ...defaultColors });
  const [animation, setAnimation] = useState('none');
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    api.get('/settings').then(res => {
      const d = res.data.data || {};
      if (d.theme_mode?.id === 'custom') {
        setMode('custom');
        try { setColors({ ...defaultColors, ...JSON.parse(d.theme_colors?.id || '{}') }); } catch {}
      } else { setPreset(d.theme_preset?.id || 'default'); }
      setAnimation(d.theme_animation?.id || 'none');
    }).finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/settings', { theme_mode: { id: mode }, theme_preset: { id: preset }, theme_colors: { id: JSON.stringify(colors) }, theme_animation: { id: animation } });
      toast.success('Tersimpan!');
    } catch { toast.error('Gagal'); }
    setSaving(false);
  };

  const cur = mode === 'preset' ? (themePresets[preset]?.colors || defaultColors) : colors;
  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div className="animate-in">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Pengaturan Tema</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setPreview(!preview)}>{preview ? 'Tutup' : 'Preview'}</Button>
          <Button onClick={save} loading={saving}>Simpan</Button>
        </div>
      </div>

      <Card className="p-4 mb-6 flex gap-4">
        <label className="flex items-center gap-2"><input type="radio" checked={mode==='preset'} onChange={() => setMode('preset')} /> Preset</label>
        <label className="flex items-center gap-2"><input type="radio" checked={mode==='custom'} onChange={() => setMode('custom')} /> Custom</label>
      </Card>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          {mode === 'preset' ? (
            <Card className="p-6">
              <h2 className="font-semibold mb-4">Pilih Preset</h2>
              <div className="grid grid-cols-2 gap-3">
                {Object.entries(themePresets).map(([k, p]) => (
                  <div key={k} onClick={() => { setPreset(k); setAnimation(p.animation); }}
                    className={`cursor-pointer rounded-xl p-4 border-2 ${preset===k ? 'border-blue-500 ring-2 ring-blue-200' : 'border-slate-200'}`}>
                    <div className="flex gap-1 mb-2">{[p.colors.primary, p.colors.secondary, p.colors.accent].map((c,i)=><div key={i} className="w-5 h-5 rounded-full" style={{backgroundColor:c}}/>)}</div>
                    <span className="text-sm font-medium">{p.name}</span>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="p-6">
              <h2 className="font-semibold mb-4">Warna Custom</h2>
              <div className="space-y-3">
                {Object.entries(colorLabels).map(([k, l]) => (
                  <div key={k} className="flex items-center gap-2">
                    <input type="color" value={colors[k]} onChange={e => setColors(c => ({...c, [k]: e.target.value}))} className="w-8 h-8 rounded cursor-pointer" />
                    <span className="text-sm flex-1">{l}</span>
                    <input type="text" value={colors[k]} onChange={e => setColors(c => ({...c, [k]: e.target.value}))} className="w-24 px-2 py-1 border rounded text-xs font-mono" />
                  </div>
                ))}
              </div>
            </Card>
          )}
          <Card className="p-6">
            <h2 className="font-semibold mb-4">Animasi</h2>
            <select value={animation} onChange={e => setAnimation(e.target.value)} className="w-full px-3 py-2 border rounded-lg">
              {animationOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Card>
        </div>

        <Card className="p-6">
          <h2 className="font-semibold mb-4">Preview</h2>
          <div className="rounded-lg overflow-hidden border" style={{backgroundColor: cur.background, minHeight: 250}}>
            <div className="p-3" style={{backgroundColor: cur.primary}}><span className="text-white font-semibold text-sm">PKAG</span></div>
            <div className="p-6 text-center" style={{backgroundColor: cur.primary}}>
              <h3 className="text-white font-bold mb-2">Selamat Datang</h3>
              <button className="px-4 py-2 rounded text-sm text-white" style={{backgroundColor: cur.secondary}}>Daftar</button>
            </div>
            <div className="p-4"><div className="rounded p-3" style={{backgroundColor: cur.surface}}>
              <span style={{color: cur.text}}>Card</span>
              <span className="ml-2 px-2 py-0.5 rounded text-xs text-white" style={{backgroundColor: cur.accent}}>Badge</span>
            </div></div>
          </div>
        </Card>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50" style={{backgroundColor: cur.background}}>
          {animation==='snow' && <SnowfallAnimation />}
          {animation==='confetti' && <ConfettiAnimation colors={[cur.primary, cur.secondary, cur.accent]} />}
          {animation==='fireworks' && <FireworksAnimation colors={[cur.primary, cur.secondary, cur.accent]} />}
          <div className="relative z-20 p-4 flex justify-between" style={{backgroundColor: cur.primary}}>
            <span className="text-white font-bold">PKAG Event</span>
            <button onClick={() => setPreview(false)} className="px-4 py-2 bg-white rounded-lg text-sm font-medium">Tutup</button>
          </div>
          <div className="relative z-20 py-20 text-center" style={{backgroundColor: cur.primary}}>
            <h1 className="text-3xl font-bold text-white mb-4">Selamat Datang</h1>
            <button className="px-6 py-3 rounded-lg text-white font-semibold" style={{backgroundColor: cur.secondary}}>Daftar</button>
          </div>
        </div>
      )}
    </div>
  );
}
