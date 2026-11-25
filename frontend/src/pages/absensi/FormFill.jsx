import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Card, Button, Input, Textarea, Loading, toast } from '../../components/ui';

// Link Google Maps opsional; bila diisi harus berupa URL http(s)
const isLink = (s) => /^https?:\/\/\S+$/i.test(s.trim());
import { FileTextIcon, CheckCircleIcon, XCircleIcon, LogOutIcon, ScanLineIcon, ClipboardListIcon } from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { useAbsensiAuthStore } from '../../hooks/useAbsensiAuth';
import { formatWib } from '../../utils/wib';
import { compressImage } from '../../utils/imageCompressor';

// Toggle on/off ala iOS untuk opsi transport.
function Toggle({ checked, onChange, label }) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <span className="text-sm font-medium text-gray-700">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${checked ? 'bg-[#002B5C]' : 'bg-gray-300'}`}
      >
        <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </button>
    </label>
  );
}

const blobToDataURL = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Gagal membaca gambar'));
    r.readAsDataURL(blob);
  });

// Halaman anggota: mengisi form absensi (konfirmasi Hadir / Tidak Hadir + catatan).
// Diakses via link yang dibagikan admin: /absensi/form/:id
export default function AbsensiFormFill() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { logout } = useAbsensiAuthStore();
  const [form, setForm] = useState(null);
  const [myResponse, setMyResponse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [choice, setChoice] = useState(''); // 'hadir' | 'tidak_hadir'
  const [note, setNote] = useState('');
  const [transport, setTransport] = useState(false);   // master: butuh transport?
  const [needPickup, setNeedPickup] = useState(false); // butuh dijemput?
  const [pickup, setPickup] = useState('');            // titik penjemputan
  const [pickupTime, setPickupTime] = useState('');    // waktu penjemputan (HH:MM)
  const [pickupMaps, setPickupMaps] = useState('');    // link Google Maps titik jemput
  const [dropoffMaps, setDropoffMaps] = useState('');  // link Google Maps titik antar
  const [needDropoff, setNeedDropoff] = useState(false); // butuh diantar pulang?
  const [dropoff, setDropoff] = useState('');          // titik pengantaran
  const [useGocorp, setUseGocorp] = useState(false);   // pakai Go Corp?
  const [gocorpImage, setGocorpImage] = useState('');  // data URL lampiran profil
  const [gocorpProcessing, setGocorpProcessing] = useState(false);

  const handleGocorpFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast.error('File harus berupa gambar'); return; }
    setGocorpProcessing(true);
    try {
      const blob = await compressImage(file, { maxWidth: 1000, maxHeight: 1000, quality: 0.7, maxSizeMB: 0.5 });
      const dataUrl = await blobToDataURL(blob);
      setGocorpImage(dataUrl);
    } catch {
      toast.error('Gagal memproses gambar, coba gambar lain');
    } finally {
      setGocorpProcessing(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const listRes = await absensiApi.get('/attendance-forms/active');
      const found = (listRes.data.data || []).find((f) => String(f.id) === String(id));
      if (!found) {
        setForm({ not_found: true });
      } else {
        setForm(found);
        setMyResponse(found.my_response || null);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat form');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleLogout = async () => {
    await logout();
    navigate('/absensi/login', { replace: true });
  };

  const handleSubmit = async (status) => {
    // Validasi ringan sebelum kirim
    if (transport) {
      if (!needPickup && !needDropoff) { toast.error('Pilih minimal salah satu: butuh dijemput atau butuh diantar pulang'); return; }
      if (needPickup && !pickup.trim()) { toast.error('Isi titik penjemputan'); return; }
      if (needPickup && !pickupTime) { toast.error('Pilih waktu penjemputan'); return; }
      if (needPickup && !pickupMaps.trim()) { toast.error('Isi link Google Maps penjemputan'); return; }
      if (needPickup && !isLink(pickupMaps)) { toast.error('Link Google Maps penjemputan tidak valid'); return; }
      if (needDropoff && !dropoff.trim()) { toast.error('Isi titik pengantaran'); return; }
      if (needDropoff && !dropoffMaps.trim()) { toast.error('Isi link Google Maps pengantaran'); return; }
      if (needDropoff && !isLink(dropoffMaps)) { toast.error('Link Google Maps pengantaran tidak valid'); return; }
      if (useGocorp && !gocorpImage) { toast.error('Lampirkan profil Go Corp (gambar)'); return; }
    }
    setSubmitting(true);
    try {
      const payload = {
        attendance_status: status,
        note: note.trim() || null,
        transport: transport ? 1 : 0,
        need_pickup: transport && needPickup ? 1 : 0,
        transport_pickup: transport && needPickup ? (pickup.trim() || null) : null,
        pickup_time: transport && needPickup ? (pickupTime || null) : null,
        pickup_maps_url: transport && needPickup ? (pickupMaps.trim() || null) : null,
        dropoff_maps_url: transport && needDropoff ? (dropoffMaps.trim() || null) : null,
        need_dropoff: transport && needDropoff ? 1 : 0,
        transport_dropoff: transport && needDropoff ? (dropoff.trim() || null) : null,
        use_gocorp: transport && useGocorp ? 1 : 0,
        gocorp_image: transport && useGocorp ? (gocorpImage || null) : null,
      };
      await absensiApi.post(`/attendance-forms/${id}/submit`, payload);
      toast.success(status === 'hadir' ? 'Terima kasih! Kehadiran kamu terkonfirmasi.' : 'Konfirmasi tidak hadir tersimpan.');
      setMyResponse({
        attendance_status: status,
        note: note.trim() || null,
        transport: payload.transport,
        need_pickup: payload.need_pickup,
        transport_pickup: payload.transport_pickup,
        pickup_time: payload.pickup_time,
        pickup_maps_url: payload.pickup_maps_url,
        dropoff_maps_url: payload.dropoff_maps_url,
        need_dropoff: payload.need_dropoff,
        transport_dropoff: payload.transport_dropoff,
        use_gocorp: payload.use_gocorp,
        has_gocorp_image: payload.gocorp_image ? 1 : 0,
      });
      setChoice('');
    } catch (err) {
      const d = err.response?.data;
      if (d?.status === 'already_submitted') {
        toast.error(d.message);
        load();
      } else {
        toast.error(d?.message || 'Gagal menyimpan');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  if (form?.not_found) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <Card className="p-8 max-w-md text-center">
          <FileTextIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-gray-900">Form tidak tersedia</h1>
          <p className="text-sm text-gray-500 mt-2">Form absensi ini tidak ditemukan, sudah ditutup, atau belum dibuka.</p>
          <div className="mt-5 flex flex-col gap-2">
            <Link to="/absensi/saya" className="text-sm text-[#002B5C] font-medium">← Ke Absensi Saya</Link>
            <button onClick={handleLogout} className="text-sm text-gray-400">Keluar</button>
          </div>
        </Card>
      </div>
    );
  }

  const alreadyFilled = !!myResponse;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-lg mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-xl font-bold text-gray-900 inline-flex items-center gap-2">
            <ClipboardListIcon className="w-5 h-5 text-[#002B5C]" />Form Absensi
          </h1>
          <button onClick={handleLogout} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-[#E31937]">
            <LogOutIcon className="w-4 h-4" />Keluar
          </button>
        </div>

        <Card className="p-5">
          <h2 className="text-lg font-bold text-gray-900 break-words">{form.title}</h2>
          {form.description && <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap break-words">{form.description}</p>}
          <div className="mt-2 text-[11px] text-gray-400 space-y-0.5">
            {form.open_at && <p>Dibuka: {formatWib(form.open_at, 'full')}</p>}
            {form.close_at && <p>Ditutup: {formatWib(form.close_at, 'full')}</p>}
          </div>

          {alreadyFilled ? (
            <div className="mt-5">
              <div className={`rounded-lg p-4 text-center ${myResponse.attendance_status === 'hadir' ? 'bg-green-50' : 'bg-red-50'}`}>
                {myResponse.attendance_status === 'hadir' ? (
                  <><CheckCircleIcon className="w-10 h-10 text-green-600 mx-auto mb-2" /><p className="font-bold text-green-700">Kamu terkonfirmasi HADIR</p></>
                ) : (
                  <><XCircleIcon className="w-10 h-10 text-red-500 mx-auto mb-2" /><p className="font-bold text-red-600">Kamu terkonfirmasi TIDAK HADIR</p></>
                )}
                {myResponse.note && <p className="text-xs text-gray-600 mt-2 whitespace-pre-wrap break-words">Catatan: {myResponse.note}</p>}
                {Number(myResponse.transport) ? (
                  <div className="mt-3 text-left bg-white/60 rounded-lg p-3 border border-gray-200 space-y-0.5">
                    <p className="text-xs font-semibold text-gray-700 mb-1">Transport</p>
                    {Number(myResponse.need_pickup) ? (
                      <p className="text-xs text-gray-600 break-words">Dijemput di: {myResponse.transport_pickup || '—'}{myResponse.pickup_time ? `, pukul ${myResponse.pickup_time} WIB` : ''}
                        {myResponse.pickup_maps_url && <> · <a className="text-[#002B5C] underline" target="_blank" rel="noopener noreferrer" href={myResponse.pickup_maps_url}>peta</a></>}</p>
                    ) : null}
                    {Number(myResponse.need_dropoff) ? (
                      <p className="text-xs text-gray-600 break-words">Diantar ke: {myResponse.transport_dropoff || '—'}
                        {myResponse.dropoff_maps_url && <> · <a className="text-[#002B5C] underline" target="_blank" rel="noopener noreferrer" href={myResponse.dropoff_maps_url}>peta</a></>}</p>
                    ) : null}
                    {Number(myResponse.use_gocorp) ? (
                      <p className="text-xs text-gray-600">Go Corp: Ya{Number(myResponse.has_gocorp_image) ? ' (profil terlampir)' : ''}</p>
                    ) : null}
                    {!Number(myResponse.need_pickup) && !Number(myResponse.need_dropoff) && !Number(myResponse.use_gocorp) && (
                      <p className="text-xs text-gray-500">Butuh transport (tanpa detail tambahan)</p>
                    )}
                  </div>
                ) : null}
                <p className="text-[11px] text-gray-400 mt-2">Hubungi admin/koordinator bila perlu mengubah.</p>
              </div>
              <Link to="/absensi/saya" className="block mt-4 text-center text-sm text-[#002B5C] font-medium">← Ke Absensi Saya</Link>
            </div>
          ) : (
            <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); if (choice) handleSubmit(choice); }}>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Konfirmasi kehadiran kamu *</label>
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" onClick={() => setChoice('hadir')}
                    className={`p-4 rounded-lg border-2 text-center transition-all ${choice === 'hadir' ? 'border-green-500 bg-green-50' : 'border-gray-200 hover:border-green-300'}`}>
                    <CheckCircleIcon className={`w-8 h-8 mx-auto mb-1 ${choice === 'hadir' ? 'text-green-600' : 'text-gray-400'}`} />
                    <span className={`text-sm font-semibold ${choice === 'hadir' ? 'text-green-700' : 'text-gray-600'}`}>Hadir</span>
                  </button>
                  <button type="button" onClick={() => setChoice('tidak_hadir')}
                    className={`p-4 rounded-lg border-2 text-center transition-all ${choice === 'tidak_hadir' ? 'border-red-500 bg-red-50' : 'border-gray-200 hover:border-red-300'}`}>
                    <XCircleIcon className={`w-8 h-8 mx-auto mb-1 ${choice === 'tidak_hadir' ? 'text-red-500' : 'text-gray-400'}`} />
                    <span className={`text-sm font-semibold ${choice === 'tidak_hadir' ? 'text-red-600' : 'text-gray-600'}`}>Tidak Hadir</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Catatan (opsional)</label>
                <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="cth. datang telat 15 menit, izin, dll." maxLength={1000} />
              </div>

              {/* Transport — master toggle membuka opsi jemput / antar / Go Corp */}
              <div className="rounded-lg border border-gray-200 p-3">
                <Toggle label="Butuh transport?" checked={transport} onChange={setTransport} />

                {transport && (
                  <div className="mt-3 space-y-3">
                    {/* Dijemput */}
                    <div className="rounded-lg bg-gray-50 p-3">
                      <Toggle label="Butuh dijemput?" checked={needPickup} onChange={setNeedPickup} />
                      {needPickup && (
                        <div className="mt-2">
                          <label className="block text-xs font-medium text-gray-600 mb-1">Titik Penjemputan *</label>
                          <Input value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="cth. Rumah / Stasiun / Kantor" maxLength={300} />
                          <label className="block text-xs font-medium text-gray-600 mb-1 mt-3">Link Google Maps *</label>
                          <Input type="url" inputMode="url" value={pickupMaps} onChange={(e) => setPickupMaps(e.target.value)} placeholder="Tempel link dari Google Maps, cth. https://maps.app.goo.gl/…" maxLength={500} />
                          <label className="block text-xs font-medium text-gray-600 mb-1 mt-3">Waktu Penjemputan (WIB) *</label>
                          <Input type="time" value={pickupTime} onChange={(e) => setPickupTime(e.target.value)} />
                        </div>
                      )}
                    </div>

                    {/* Diantar pulang */}
                    <div className="rounded-lg bg-gray-50 p-3">
                      <Toggle label="Butuh diantar pulang?" checked={needDropoff} onChange={setNeedDropoff} />
                      {needDropoff && (
                        <div className="mt-2">
                          <label className="block text-xs font-medium text-gray-600 mb-1">Titik Pengantaran Pulang *</label>
                          <Input value={dropoff} onChange={(e) => setDropoff(e.target.value)} placeholder="cth. Alamat tujuan" maxLength={300} />
                          <label className="block text-xs font-medium text-gray-600 mb-1 mt-3">Link Google Maps *</label>
                          <Input type="url" inputMode="url" value={dropoffMaps} onChange={(e) => setDropoffMaps(e.target.value)} placeholder="Tempel link dari Google Maps, cth. https://maps.app.goo.gl/…" maxLength={500} />
                        </div>
                      )}
                    </div>

                    {/* Go Corp */}
                    <div className="rounded-lg bg-gray-50 p-3">
                      <Toggle label="Apakah Anda berkenan memakai Go Corp?" checked={useGocorp} onChange={setUseGocorp} />
                      {useGocorp && (
                        <div className="mt-2">
                          <p className="text-xs text-gray-500 mb-2">Harap lampirkan profil Gojek (nama, no. telp, email).</p>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleGocorpFile}
                            className="block w-full text-xs text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-[#002B5C] file:text-white hover:file:bg-[#003a7a]"
                          />
                          {gocorpProcessing && <p className="text-xs text-gray-400 mt-2">Memproses gambar…</p>}
                          {gocorpImage && !gocorpProcessing && (
                            <div className="mt-2">
                              <img src={gocorpImage} alt="Profil Go Corp" className="max-h-40 rounded-lg border border-gray-200" />
                              <button type="button" onClick={() => setGocorpImage('')} className="mt-1 text-xs text-[#E31937]">Hapus gambar</button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Button type="submit" className="w-full" loading={submitting} disabled={!choice || gocorpProcessing}>
                Kirim Konfirmasi
              </Button>
            </form>
          )}
        </Card>

        <div className="mt-4 text-center">
          <Link to="/absensi/scan" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-[#002B5C]">
            <ScanLineIcon className="w-4 h-4" />Scan Konsumsi
          </Link>
        </div>
      </div>
    </div>
  );
}
