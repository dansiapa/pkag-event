import { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import { PlusIcon, EditIcon, TrashIcon, UsersIcon, ToggleLeftIcon, ToggleRightIcon, UploadIcon, XIcon, MailIcon, TicketIcon, ClockIcon } from '../../components/icons';
import { Card, Button, Modal, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';
import { compressImage, renameForType } from '../../utils/imageCompressor';

// Batas aman setelah kompresi (harus di bawah limit server)
const MAX_UPLOAD_MB = 4;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const defaultForm = { name_id: '', name_en: '', description_id: '', description_en: '', event_date: '', location: '', total_tickets: 100, restrict_email: false, max_ticket_per_person: 2, internal_astra: false, consumption_enabled: false, event_concept: '', natal_anak_enabled: false, natal_anak_quota: 50, registration_start: '', registration_end: '' };

// Periode registrasi: input datetime-local (waktu lokal perangkat admin) <-> ISO UTC di server.
const pad2 = (n) => String(n).padStart(2, '0');
const isoToLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const localInputToIso = (v) => (v ? new Date(v).toISOString() : '');

/** Status periode registrasi untuk badge di daftar event. */
function registrationWindowStatus(ev) {
  const now = Date.now();
  if (ev.registration_start && now < Date.parse(ev.registration_start)) return { label: 'Registrasi belum dibuka', cls: 'bg-slate-100 text-slate-700' };
  if (ev.registration_end && now > Date.parse(ev.registration_end)) return { label: 'Registrasi ditutup', cls: 'bg-gray-200 text-gray-700' };
  if (ev.registration_start || ev.registration_end) return { label: 'Registrasi dibuka', cls: 'bg-blue-100 text-blue-800' };
  return null;
}
const fmtDateTime = (iso) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Saran konsep event (sementara hardcode).
const CONCEPT_SUGGESTIONS = ['Natal Astra'];
const isNatalAstra = (concept) => (concept || '').trim().toLowerCase() === 'natal astra';

// Batas atas untuk "maks tiket per orang" (dicek juga di backend).
const MAX_PER_PERSON = 50;

const specialLinkUrl = (ev) =>
  ev?.special_link_key ? `${window.location.origin}/events/${ev.slug}/register?k=${ev.special_link_key}` : '';

/** Link registrasi khusus: pendaftar lewat link ini tidak dikenai pembatasan prefix email. */
function SpecialLink({ editing, onChanged }) {
  const [busy, setBusy] = useState(false);
  const url = specialLinkUrl(editing);

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success('Link khusus disalin'); }
    catch { toast.error('Gagal menyalin link'); }
  };
  const regenerate = async () => {
    if (url && !confirm('Buat link baru? Link lama tidak akan berlaku lagi.')) return;
    setBusy(true);
    try {
      const res = await api.post(`/events/${editing.id}/special-link`);
      onChanged(res.data.data.special_link_key);
      toast.success(url ? 'Link baru dibuat' : 'Link khusus dibuat');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal membuat link');
    } finally { setBusy(false); }
  };

  return (
    <div className="p-3 rounded-lg border border-dashed border-indigo-300 bg-indigo-50">
      <p className="text-sm font-medium text-gray-700">Link Registrasi Khusus</p>
      <p className="text-xs text-gray-500 mt-0.5">
        Pendaftar lewat link ini <strong>tidak dibatasi prefix email</strong>. Bagikan hanya ke tamu yang diundang.
      </p>
      {!editing ? (
        <p className="text-xs text-indigo-700 mt-2">Link otomatis dibuat setelah event disimpan. Buka "Edit" untuk menyalinnya.</p>
      ) : url ? (
        <div className="mt-2 space-y-2">
          <p className="text-xs font-mono break-all bg-white border border-indigo-200 rounded p-2 text-gray-700">{url}</p>
          <div className="flex gap-2">
            <button type="button" onClick={copy} className="h-8 px-3 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700">Salin link</button>
            <button type="button" onClick={regenerate} disabled={busy} className="h-8 px-3 rounded-lg border border-indigo-300 text-indigo-700 text-xs hover:bg-indigo-100 disabled:opacity-50">
              {busy ? 'Memproses...' : 'Ganti link'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={regenerate} disabled={busy} className="mt-2 h-8 px-3 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50">
          {busy ? 'Memproses...' : 'Buat link khusus'}
        </button>
      )}
    </div>
  );
}

export default function AdminEvents() {
  const { isAdmin } = useOutletContext() || {};
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(defaultForm);
  const [posterFile, setPosterFile] = useState(null);
  const [posterPreview, setPosterPreview] = useState(null);
  const [posterInfo, setPosterInfo] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  const fetchEvents = () => {
    api.get('/events/admin/all')
      .then(res => setEvents(res.data.data || []))
      .catch(() => toast.error('Gagal memuat events'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchEvents(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.registration_start && form.registration_end && form.registration_end <= form.registration_start) {
      toast.error('Waktu tutup registrasi harus setelah waktu mulai');
      return;
    }
    const payload = {
      ...form,
      registration_start: localInputToIso(form.registration_start),
      registration_end: localInputToIso(form.registration_end),
    };
    setSaving(true);
    try {
      if (editing) {
        if (posterFile) {
          // Kirim sebagai multipart agar poster bisa diganti
          const formData = new FormData();
          Object.keys(payload).forEach(key => {
            if (payload[key] !== undefined && payload[key] !== null) formData.append(key, payload[key]);
          });
          formData.append('poster', posterFile);
          await api.put(`/events/${editing.id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        } else {
          await api.put(`/events/${editing.id}`, payload);
        }
        toast.success('Event diperbarui');
      } else {
        const formData = new FormData();
        Object.keys(payload).forEach(key => formData.append(key, payload[key]));
        if (posterFile) formData.append('poster', posterFile);
        await api.post('/events', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Event dibuat');
      }
      setShowModal(false);
      setEditing(null);
      setForm(defaultForm);
      setPosterFile(null);
      setPosterPreview(null);
      setPosterInfo('');
      fetchEvents();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  // Kompres gambar sebelum upload (sama seperti di Gallery)
  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar');
      return;
    }

    setPosterPreview(URL.createObjectURL(file));
    setPosterInfo(`Memproses ${(file.size / 1024 / 1024).toFixed(2)} MB...`);

    try {
      let imageToUpload = file;

      // Selalu kompres bila lebih dari 1MB
      if (file.size > 1024 * 1024) {
        const compressedBlob = await compressImage(file, {
          maxWidth: 1920,
          maxHeight: 1920,
          quality: 0.85,
          maxSizeMB: MAX_UPLOAD_MB
        });
        imageToUpload = new File([compressedBlob], renameForType(file.name, compressedBlob.type), { type: compressedBlob.type });
      }

      if (imageToUpload.size > MAX_UPLOAD_BYTES) {
        toast.error(`Gambar masih ${(imageToUpload.size / 1024 / 1024).toFixed(2)}MB setelah dikompres. Maksimal ${MAX_UPLOAD_MB}MB.`);
        clearPoster();
        return;
      }

      setPosterFile(imageToUpload);
      setPosterInfo(`${(file.size / 1024 / 1024).toFixed(2)} MB → ${(imageToUpload.size / 1024 / 1024).toFixed(2)} MB (siap diunggah)`);
    } catch (err) {
      console.error('Compress error:', err);
      toast.error('Gagal memproses gambar');
      clearPoster();
    }
  };

  const clearPoster = () => {
    setPosterFile(null);
    setPosterPreview(null);
    setPosterInfo('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleEdit = (event) => {
    setEditing(event);
    setForm({
      name_id: event.name_id, name_en: event.name_en,
      description_id: event.description_id || '', description_en: event.description_en || '',
      event_date: event.event_date?.slice(0, 16), location: event.location || '', total_tickets: event.total_tickets,
      restrict_email: !!event.restrict_email,
      max_ticket_per_person: event.max_ticket_per_person || 2,
      internal_astra: !!event.internal_astra,
      // Kolom lama tanpa nilai dianggap aktif (sesuai DEFAULT 1 di DB).
      consumption_enabled: event.consumption_enabled === undefined || event.consumption_enabled === null
        ? true : !!Number(event.consumption_enabled),
      event_concept: event.event_concept || '',
      natal_anak_enabled: !!Number(event.natal_anak_enabled),
      natal_anak_quota: event.natal_anak_quota ?? 0,
      registration_start: isoToLocalInput(event.registration_start),
      registration_end: isoToLocalInput(event.registration_end)
    });
    clearPoster();
    setShowModal(true);
  };

  const handleDelete = async (id) => {
    if (!confirm('Hapus event ini?')) return;
    try {
      await api.delete(`/events/${id}`);
      toast.success('Event dihapus');
      fetchEvents();
    } catch { toast.error('Gagal menghapus'); }
  };

  const handleToggleActive = async (event) => {
    try {
      await api.put(`/events/${event.id}`, { is_active: event.is_active ? 0 : 1 });
      toast.success(event.is_active ? 'Event dinonaktifkan' : 'Event diaktifkan');
      fetchEvents();
    } catch {
      toast.error('Gagal mengubah status');
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Events</h1>
        {isAdmin && (
          <Button onClick={() => { setEditing(null); setForm({ ...defaultForm }); setPosterFile(null); setPosterPreview(null); setShowModal(true); }}>
            <PlusIcon className="w-4 h-4 mr-2" />Tambah Event
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {events.length === 0 ? (
          <Card className="p-8 text-center text-gray-500">Belum ada event</Card>
        ) : events.map((event) => (
          <Card key={event.id} className={`p-4 ${!event.is_active ? 'opacity-60' : ''}`}>
            <div className="flex items-center gap-4">
              {event.poster_path ? (
                <img src={event.poster_path} alt={event.name_en} className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
              ) : (
                <div className={`w-12 h-12 rounded-lg ${event.is_active ? 'bg-blue-500' : 'bg-gray-400'} flex-shrink-0 flex items-center justify-center text-white font-bold`}>
                  {event.name_en?.charAt(0) || 'E'}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold truncate">{event.name_en}</h3>
                  {!event.is_active && (
                    <span className="px-2 py-0.5 text-xs bg-gray-200 text-gray-600 rounded-full">Nonaktif</span>
                  )}
                  {!!event.restrict_email && (
                    <span
                      className="px-2 py-0.5 text-xs bg-amber-100 text-amber-800 rounded-full inline-flex items-center gap-1"
                      title="Pendaftaran dibatasi ke daftar Prefix Email"
                    >
                      <MailIcon className="w-3 h-3" />Prefix Email
                    </span>
                  )}
                  {event.event_concept && (
                    <span className="px-2 py-0.5 text-xs bg-red-100 text-red-800 rounded-full" title="Konsep event">
                      {event.event_concept}
                      {Number(event.natal_anak_enabled) === 1 && ` · Natal Anak ${event.natal_anak_used || 0}/${event.natal_anak_quota || 0}`}
                    </span>
                  )}
                  {(() => {
                    const st = registrationWindowStatus(event);
                    if (!st) return null;
                    const title = [event.registration_start && `Dibuka ${fmtDateTime(event.registration_start)}`,
                      event.registration_end && `Ditutup ${fmtDateTime(event.registration_end)}`].filter(Boolean).join(' · ');
                    return <span className={`px-2 py-0.5 text-xs rounded-full ${st.cls}`} title={title}>{st.label}</span>;
                  })()}
                  {Number(event.consumption_enabled) === 1 && (
                    <span
                      className="px-2 py-0.5 text-xs bg-green-100 text-green-800 rounded-full"
                      title="Usher dapat scan pengambilan konsumsi untuk event ini"
                    >
                      Konsumsi
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-500">{new Date(event.event_date).toLocaleDateString('id-ID')}</p>
                <p className="text-xs text-gray-400 inline-flex items-center gap-1 mt-0.5">
                  <TicketIcon className="w-3 h-3" />
                  Maks {event.max_ticket_per_person || 2} tiket/orang
                </p>
              </div>
              {/* Jumlah TERDAFTAR / kapasitas (dihitung server dari tiket).
                  Natal: Umum = dewasa; Anak = anak + pendamping anak. */}
              <div className="flex items-center gap-2 text-sm text-gray-500" title="Tiket terdaftar / kapasitas">
                <UsersIcon className="w-4 h-4" />
                {Number(event.natal_anak_enabled) === 1 ? (
                  <span className="text-right leading-tight">
                    <span className="block">Umum {event.main_used ?? 0}/{event.total_tickets}</span>
                    <span className="block text-xs">Anak {event.natal_anak_used ?? 0}/{event.natal_anak_quota || 0}</span>
                  </span>
                ) : (
                  <span>{event.main_used ?? 0}/{event.total_tickets}</span>
                )}
              </div>
              {isAdmin && (
                <div className="flex gap-1">
                  <button 
                    onClick={() => handleToggleActive(event)} 
                    className="p-2 hover:bg-gray-100 rounded-lg"
                    title={event.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                  >
                    {event.is_active ? (
                      <ToggleRightIcon className="w-5 h-5 text-green-500" />
                    ) : (
                      <ToggleLeftIcon className="w-5 h-5 text-gray-400" />
                    )}
                  </button>
                  <button onClick={() => handleEdit(event)} className="p-2 hover:bg-gray-100 rounded-lg">
                    <EditIcon className="w-4 h-4 text-gray-600" />
                  </button>
                  <button onClick={() => handleDelete(event.id)} className="p-2 hover:bg-gray-100 rounded-lg">
                    <TrashIcon className="w-4 h-4 text-red-500" />
                  </button>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Event' : 'Tambah Event'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Konsep event — teks bebas dengan saran (hardcode) */}
          <div>
            <Input
              label="Konsep Event"
              list="event-concept-suggestions"
              placeholder="Pilih saran atau ketik sendiri (opsional)"
              value={form.event_concept}
              onChange={e => setForm({ ...form, event_concept: e.target.value })}
            />
            <datalist id="event-concept-suggestions">
              {CONCEPT_SUGGESTIONS.map(c => <option key={c} value={c} />)}
            </datalist>
          </div>

          {/* Pengaturan khusus konsep Natal Astra */}
          {isNatalAstra(form.event_concept) && (
            <div className="p-3 rounded-lg border border-dashed border-red-300 bg-red-50">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={!!form.natal_anak_enabled}
                  onChange={e => setForm({ ...form, natal_anak_enabled: e.target.checked })}
                />
                <span className="flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                    <UsersIcon className="w-4 h-4 text-red-600" />
                    Aktifkan Natal Anak
                  </span>
                  <span className="block text-xs text-gray-500 mt-0.5">
                    {form.natal_anak_enabled
                      ? 'Form registrasi memakai daftar peserta (1 QR maks. 5 orang). Dewasa memakai "Total Tiket" (Natal Umum); anak & pendamping anak memakai kuota Natal Anak.'
                      : 'Nonaktif — event ini tanpa sesi Natal Anak.'}
                  </span>
                </span>
              </label>
              {form.natal_anak_enabled && (
                <div className="mt-3 pl-6">
                  <Input
                    label="Kuota Natal Anak"
                    type="number"
                    min="0"
                    value={form.natal_anak_quota}
                    onChange={e => setForm({ ...form, natal_anak_quota: e.target.value })}
                    hint={editing
                      ? `Terisi ${editing.natal_anak_used || 0} anak. Pendaftaran anak ditolak bila kuota penuh.`
                      : 'Jumlah maksimal anak yang bisa ikut Natal Anak.'}
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <Input label="Nama (ID)" value={form.name_id} onChange={e => setForm({ ...form, name_id: e.target.value })} required />
            <Input label="Nama (EN)" value={form.name_en} onChange={e => setForm({ ...form, name_en: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Tanggal" type="datetime-local" value={form.event_date} onChange={e => setForm({ ...form, event_date: e.target.value })} required />
            <Input label="Lokasi" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} />
          </div>

          {/* Periode registrasi — di luar rentang ini pendaftaran ditolak */}
          <div className="p-3 rounded-lg border border-dashed border-gray-300 bg-gray-50">
            <p className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <ClockIcon className="w-4 h-4 text-gray-500" />Periode Registrasi
            </p>
            <p className="text-xs text-gray-500 mt-0.5 mb-3">
              Pendaftaran hanya bisa dilakukan di antara waktu ini (juga lewat link khusus). Kosongkan untuk tanpa batas.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Dibuka mulai" type="datetime-local" value={form.registration_start}
                onChange={e => setForm({ ...form, registration_start: e.target.value })} />
              <Input label="Ditutup pada" type="datetime-local" value={form.registration_end}
                min={form.registration_start || undefined}
                onChange={e => setForm({ ...form, registration_end: e.target.value })}
                error={form.registration_start && form.registration_end && form.registration_end <= form.registration_start
                  ? 'Harus setelah waktu mulai' : undefined} />
            </div>
          </div>

          <Input label="Total Tiket" type="number" value={form.total_tickets} onChange={e => setForm({ ...form, total_tickets: e.target.value })} />

          {/* Batas tiket per orang — dinamis, diatur admin per event */}
          <Input
            label="Maks Tiket per Orang"
            type="number"
            min="1"
            max={MAX_PER_PERSON}
            value={form.max_ticket_per_person}
            onChange={e => setForm({ ...form, max_ticket_per_person: e.target.value })}
            hint={`1-${MAX_PER_PERSON} orang. Pendaftaran lebih dari ini akan ditolak.`}
          />

          {/* Pembatasan prefix email — daftar prefix dikelola di menu "Prefix Email" */}
          <div className="p-3 rounded-lg border border-dashed border-gray-300 bg-gray-50">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={!!form.restrict_email}
                onChange={e => setForm({ ...form, restrict_email: e.target.checked })}
              />
              <span className="flex-1">
                <span className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                  <MailIcon className="w-4 h-4 text-[#002B5C]" />
                  Batasi Prefix Email
                </span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {form.restrict_email
                    ? 'Hanya email dengan domain dari menu "Prefix Email" yang boleh mendaftar.'
                    : 'Belum dicentang — peserta boleh memakai email apa saja.'}
                </span>
              </span>
            </label>
          </div>

          {/* Event Internal Astra — peserta memilih Karyawan / Pekerja Gedung */}
          <div className="p-3 rounded-lg border border-dashed border-amber-300 bg-amber-50">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={!!form.internal_astra}
                onChange={e => setForm({ ...form, internal_astra: e.target.checked })}
              />
              <span className="flex-1">
                <span className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                  <UsersIcon className="w-4 h-4 text-amber-600" />
                  Event Internal Astra
                </span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {form.internal_astra
                    ? 'Saat checkout, peserta memilih "Karyawan Astra" atau "Pekerja Gedung Astra". Karyawan Astra wajib memakai email domain Astra (prefix).'
                    : 'Nonaktif — peserta tidak diminta memilih tipe karyawan/pekerja gedung.'}
                </span>
              </span>
            </label>
          </div>

          {/* Link registrasi khusus — melewati pembatasan prefix email */}
          {(form.restrict_email || form.internal_astra) && (
            <SpecialLink editing={editing} onChanged={(key) => {
              setEditing({ ...editing, special_link_key: key });
              setEvents(evts => evts.map(ev => ev.id === editing.id ? { ...ev, special_link_key: key } : ev));
            }} />
          )}

          {/* Scan Konsumsi — tampilkan tab "Konsumsi" di scanner usher untuk event ini */}
          <div className="p-3 rounded-lg border border-dashed border-green-300 bg-green-50">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={!!form.consumption_enabled}
                onChange={e => setForm({ ...form, consumption_enabled: e.target.checked })}
              />
              <span className="flex-1">
                <span className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                  <TicketIcon className="w-4 h-4 text-green-700" />
                  Aktifkan Scan Konsumsi
                </span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {form.consumption_enabled
                    ? 'Usher dapat beralih ke mode "Konsumsi" di scanner untuk mencatat pengambilan makanan/snack. Atur sesinya di menu Konsumsi.'
                    : 'Nonaktif — scanner hanya menampilkan mode Check-in untuk event ini.'}
                </span>
              </span>
            </label>
          </div>
          
          {/* Poster Upload - Tersedia untuk tambah & edit */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Poster Event {editing && <span className="text-gray-400 font-normal">(biarkan kosong jika tidak ingin mengganti)</span>}
            </label>

            {/* Poster lama saat edit */}
            {editing && editing.poster_path && !posterPreview && (
              <div className="mb-3 flex items-center gap-3">
                <img src={editing.poster_path} alt="Poster saat ini" className="w-32 h-20 object-cover rounded-lg border" />
                <span className="text-xs text-gray-500">Poster saat ini</span>
              </div>
            )}

            <div className="flex items-center gap-4">
              {posterPreview ? (
                <div className="relative">
                  <img src={posterPreview} alt="Preview" className="w-32 h-20 object-cover rounded-lg border" />
                  <button type="button" onClick={clearPoster} className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full">
                    <XIcon className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <label className="flex items-center gap-2 px-4 py-2 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                  <UploadIcon className="w-5 h-5 text-gray-400" />
                  <span className="text-sm text-gray-500">Pilih gambar</span>
                  <input type="file" ref={fileInputRef} accept="image/*" onChange={handleFileChange} className="hidden" />
                </label>
              )}
            </div>

            {posterInfo && (
              <p className="mt-2 text-xs text-gray-500">{posterInfo}</p>
            )}
            <p className="mt-1 text-xs text-gray-400">Gambar besar otomatis dikompres (maks. {MAX_UPLOAD_MB}MB setelah kompresi).</p>
          </div>
          
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Batal</Button>
            <Button type="submit" loading={saving}>{saving ? 'Menyimpan...' : (editing ? 'Simpan' : 'Buat')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
