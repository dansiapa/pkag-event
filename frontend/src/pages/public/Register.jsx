import { useState, useEffect, useRef } from 'react';
import { scrollToFirstError } from '../../utils/scrollToError';
import { registrationWindow, formatWib } from '../../utils/registrationWindow';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeftIcon, CheckIcon, CalendarIcon, MapPinIcon, MinusIcon, PlusIcon, CopyIcon, DownloadIcon, MailIcon, AlertCircleIcon } from '../../components/icons';
import { useLanguageStore } from '../../hooks/useLanguage';
import SiteShell from '../../site/SiteShell';
import { BookingLayout, BookingInfo, BookingConsents, SiteSubmit, allConsentsChecked, TicketFlowModal, flowEnabled } from '../../site/Booking';
import { useSiteStore } from '../../site/useSite';
import { tx } from '../../site/helpers';
import { Button, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';
import NatalParticipants, { validateGroup, toPayload, CATEGORY } from './NatalParticipants';

const isNatalEvent = (ev) =>
  String(ev?.event_concept || '').trim().toLowerCase() === 'natal astra' && Number(ev?.natal_anak_enabled) === 1;

// Email yang domainnya tidak diizinkan. Daftar domain yang benar SENGAJA
// tidak ditampilkan ke peserta — cukup informasi bahwa email tidak bisa dipakai.
const EMAIL_NOT_ALLOWED_MSG = 'Email tidak dapat digunakan untuk event ini';

// Isian form disimpan di localStorage per event, supaya tidak hilang saat
// halaman di-refresh / tab tertutup. Dihapus setelah berhasil daftar.
const DRAFT_TTL = 7 * 24 * 60 * 60 * 1000; // 7 hari
const EMPTY_FORM = { full_name: '', email: '', phone: '', organization: '', ticket_count: 1, attendee_type: '' };
const draftKeyFor = (slug) => `pkag-reg-draft:${slug}`;

function loadDraft(key) {
  try {
    const d = JSON.parse(localStorage.getItem(key) || 'null');
    if (!d || typeof d !== 'object' || Date.now() - (d.savedAt || 0) > DRAFT_TTL) {
      localStorage.removeItem(key);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

function clearDraft(key) {
  try {
    localStorage.removeItem(key);
    localStorage.removeItem(`${key}:editor`);
  } catch { /* storage tidak tersedia */ }
}

export default function Register() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const accessKey = searchParams.get('k') || '';
  const { language } = useLanguageStore();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(null);
  const [errors, setErrors] = useState({});
  const booking = useSiteStore((st) => st.site.booking);
  // Centang persetujuan (Admin → Tampilan Website → Halaman Booking)
  const [consents, setConsents] = useState([]);
  // Pop-up alur tiket: tampil saat halaman dibuka, wajib "Lanjutkan" sebelum submit.
  const [flowAccepted, setFlowAccepted] = useState(false);
  const [flowOpen, setFlowOpen] = useState(true);
  const draftKey = draftKeyFor(slug);
  const [savedDraft] = useState(() => loadDraft(draftKey));
  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, ...(savedDraft?.form || {}) }));
  // Prefix email yang diizinkan (diambil bila event membatasi prefix ATAU internal Astra)
  const [allowedPrefixes, setAllowedPrefixes] = useState([]);
  // Registrasi Natal: daftar peserta (index 0 = pendaftar sendiri).
  const [participants, setParticipants] = useState(() =>
    Array.isArray(savedDraft?.participants) && savedDraft.participants.length
      ? savedDraft.participants
      : [{ category: 'dewasa' }]);
  const [division, setDivision] = useState(() => savedDraft?.division || '');
  const [editingParticipant, setEditingParticipant] = useState(false);
  const [draftRestored, setDraftRestored] = useState(!!savedDraft);
  // Dinaikkan saat "Kosongkan form" supaya kartu peserta ikut di-reset.
  const [resetCount, setResetCount] = useState(0);
  // Gagal validasi -> scroll & fokus ke isian pertama yang salah.
  const formRef = useRef(null);
  const [errorTick, setErrorTick] = useState(0);
  const [participantCheck, setParticipantCheck] = useState(0);
  useEffect(() => { if (errorTick) scrollToFirstError(formRef.current); }, [errorTick]);

  // Simpan isian setiap kali berubah (selama belum berhasil daftar).
  useEffect(() => {
    if (success) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ form, participants, division, savedAt: Date.now() }));
    } catch { /* storage penuh / diblokir — abaikan */ }
  }, [draftKey, form, participants, division, success]);

  const resetDraft = () => {
    clearDraft(draftKey);
    setForm(EMPTY_FORM);
    setParticipants([{ category: 'dewasa' }]);
    setDivision('');
    setErrors({});
    setEditingParticipant(false);
    setDraftRestored(false);
    setResetCount((n) => n + 1);
  };

  useEffect(() => {
    api.get(`/events/${slug}`)
      .then((e) => {
        setEvent(e.data.data);
        // Ambil daftar domain yang diizinkan bila event membatasi prefix ATAU
        // event Internal Astra (karyawan Astra wajib email domain Astra).
        if (e.data.data?.restrict_email || e.data.data?.internal_astra) {
          api.get('/email-prefixes')
            .then(r => setAllowedPrefixes(r.data.data || []))
            .catch(() => {});
        }
      })
      .catch(() => navigate('/events'))
      .finally(() => setLoading(false));
  }, [slug, navigate]);

  // Batas tiket mengikuti pengaturan event (default 2 seperti sebelumnya).
  const maxPerPerson = Math.min(Math.max(event?.max_ticket_per_person || 2, 1), 50);
  const isInternalAstra = !!event?.internal_astra;
  const natalMode = isNatalEvent(event);
  const regWindow = registrationWindow(event);
  // Sisa kuota Natal Anak (null = tidak diketahui).
  // Anak + pendamping anak memakai kuota ini. null = tanpa batas (tidak diketahui
  // atau admin mengizinkan melebihi kapasitas).
  const overCapacity = Number(event?.allow_over_capacity) === 1;
  const anakLeft = natalMode && !overCapacity && event?.natal_anak_quota != null
    ? Math.max(Number(event.natal_anak_quota) - Number(event.natal_anak_used || 0), 0)
    : null;
  // Prefix email hanya diwajibkan untuk "Karyawan Astra" (bukan pekerja gedung),
  // atau bila event memang mencentang "Batasi Prefix Email".
  // Link registrasi khusus (?k=...) melewati pembatasan ini — kuncinya dicek di server.
  const requireEmailPrefix = !accessKey && (!!event?.restrict_email || (isInternalAstra && form.attendee_type === 'karyawan'));

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: '' });
  };

  const adjustTicket = (delta) => {
    const newCount = Math.min(Math.max(form.ticket_count + delta, 1), maxPerPerson);
    setForm({ ...form, ticket_count: newCount });
  };

  /** Samakan logika pencocokan prefix dengan backend (api/routes/emailPrefixes.js). */
  const emailAllowed = (email) => {
    const at = String(email).lastIndexOf('@');
    if (at < 0) return false;
    const domain = email.slice(at + 1).trim().toLowerCase();
    return allowedPrefixes.some(p => {
      const pref = String(p.prefix || '').trim().toLowerCase();
      return domain === pref || domain === `www.${pref}`;
    });
  };

  const validate = () => {
    const errs = {};
    if (!form.full_name.trim()) errs.full_name = 'Nama wajib diisi';
    if (!form.email.trim()) errs.email = 'Email wajib diisi';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Format email tidak valid';
    else if (requireEmailPrefix && allowedPrefixes.length && !emailAllowed(form.email)) {
      // Sengaja tidak menampilkan daftar domain yang diizinkan.
      errs.email = EMAIL_NOT_ALLOWED_MSG;
    }
    if (isInternalAstra && !form.attendee_type) {
      errs.attendee_type = 'Pilih tipe peserta (Karyawan Astra / Pekerja Gedung Astra)';
    }
    if (!form.phone.trim()) errs.phone = 'Nomor HP wajib diisi';
    else if (!/^[\d\s+()-]{10,15}$/.test(form.phone.replace(/\s/g, ''))) errs.phone = 'Format nomor HP tidak valid';
    if (natalMode) {
      if (editingParticipant) errs.participants = 'Klik "Simpan" pada data peserta yang sedang diisi terlebih dahulu.';
      else {
        const g = validateGroup(participants, { anakLeft, adultLeft: overCapacity ? null : (event?.available_tickets ?? null) });
        if (g) errs.participants = g;
      }
    } else if (form.ticket_count > maxPerPerson) errs.submit = `Maksimal ${maxPerPerson} tiket per orang`;
    if (!allConsentsChecked(booking, consents)) errs.consent = 'Centang semua persetujuan terlebih dahulu';
    if (flowEnabled(booking) && !flowAccepted) {
      setFlowOpen(true);
      return false;
    }
    setErrors(errs);
    const ok = Object.keys(errs).length === 0;
    if (!ok) {
      setErrorTick((n) => n + 1);
      if (natalMode && editingParticipant) setParticipantCheck((n) => n + 1);
    }
    return ok;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const body = natalMode
        ? { ...form, event_id: event.id, division, ticket_count: participants.length, participants: toPayload(participants) }
        : { ...form, event_id: event.id };
      if (accessKey) body.access_key = accessKey;
      const res = await api.post('/registrations', body);
      if (res.data.success) {
        clearDraft(draftKey);
        setSuccess(res.data.data);
      }
    } catch (err) {
      const d = err.response?.data;
      const msg = d?.message || 'Gagal mendaftar';
      // Backend menandai field yang bentrok (email / nomor HP) supaya
      // pesannya muncul di kolom yang tepat, bukan sebagai pesan umum.
      const field = d?.data?.field;
      if (field === 'email') setErrors({ email: msg });
      else if (field === 'phone') setErrors({ phone: msg });
      else if (field === 'attendee_type') setErrors({ attendee_type: msg });
      else if (field === 'participants') setErrors({ participants: msg });
      else if (msg.includes('HP') || msg.includes('phone')) setErrors({ phone: msg });
      else setErrors({ submit: msg });
      setErrorTick((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><Loading size="lg" /></div>;
  }

  const name = language === 'id' ? event?.name_id : event?.name_en;
  const formatDate = (date) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(date));

  // Link tiket permanen - bisa dibuka ulang kapan saja
  const ticketLink = success
    ? (success.ticket_url && success.ticket_url.startsWith('http')
        ? success.ticket_url
        : `${window.location.origin}/ticket/${success.ticket_code}`)
    : '';

  const copyTicketLink = async () => {
    try {
      await navigator.clipboard.writeText(ticketLink);
      toast.success('Link tiket disalin');
    } catch {
      toast.error('Gagal menyalin link');
    }
  };

  const downloadQR = async () => {
    try {
      const res = await api.get(`/registrations/ticket/${success.ticket_code}/qr.png`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tiket-${success.ticket_code}.png`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success('QR code diunduh');
    } catch {
      toast.error('Gagal mengunduh QR code');
    }
  };

  if (success) {
    return (
      <SiteShell title={name}>
        <div className="pt-10 pb-12 px-4 flex items-center justify-center">
          <div className="bg-white rounded-xl border border-slate-200 p-8 max-w-md w-full text-center animate-in">
            <div className="w-14 h-14 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckIcon className="w-7 h-7 text-emerald-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 mb-1">Pendaftaran Berhasil!</h2>
            <p className="text-slate-500 mb-6">
              {success.ticket_count > 1 ? `${success.ticket_count} tiket Anda sudah siap` : 'Tiket Anda sudah siap'}
            </p>
            <div className="bg-slate-50 rounded-lg p-4 mb-6">
              <p className="text-xs text-slate-500 mb-1">Kode Tiket</p>
              <p className="font-mono text-xl font-bold text-blue-600">{success.ticket_code}</p>
              {success.ticket_count > 1 && (
                <p className="text-sm text-slate-500 mt-1">Berlaku untuk {success.ticket_count} orang</p>
              )}
            </div>
            {success.single_qr ? (
              <div className="mb-6">
                <img src={success.qr_code} alt="QR Code" className="mx-auto w-48 h-48 rounded-lg" />
                <p className="text-xs text-slate-500 mt-2">
                  1 QR untuk {success.ticket_count} peserta. Tunjukkan kepada usher saat registrasi ulang.
                </p>
                {success.participants?.length > 0 && (
                  <ul className="mt-4 text-left divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {success.participants.map((p, i) => (
                      <li key={i} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                        <span className="text-slate-800 truncate">{i + 1}. {p.name}</span>
                        <span className={`shrink-0 px-2 py-0.5 rounded-full border text-xs ${CATEGORY[p.category]?.pill || ''}`}>
                          {p.category_label}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (success.qr_codes?.length > 1 || success.ticket_count > 1) && success.qr_codes ? (
              <div className="mb-6">
                <p className="text-sm font-medium text-slate-700 mb-3">
                  {success.ticket_count} QR Code Tiket
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {success.qr_codes.map((qr, i) => (
                    <div key={i} className="border border-slate-200 rounded-lg p-3">
                      <img src={qr} alt={`QR Code Tiket ${i + 1}`} className="mx-auto w-full max-w-[140px] aspect-square" />
                      <p className="text-[11px] font-semibold text-slate-500 mt-2">Tiket {i + 1}</p>
                      <p className="text-[10px] font-mono text-slate-400 break-all">{success.ticket_codes?.[i]}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-500 mt-3">
                  Tunjukkan masing-masing QR code kepada petugas saat check-in.
                </p>
              </div>
            ) : success.qr_code ? (
              <div className="mb-6">
                <img src={success.qr_code} alt="QR Code" className="mx-auto w-44 h-44 rounded-lg" />
              </div>
            ) : null}

            {/* Status pengiriman email */}
            {success.email_sent ? (
              <div className="mb-6 p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2 text-left">
                <MailIcon className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                <p className="text-sm text-emerald-700">
                  E-tiket berisi QR code sudah dikirim ke <span className="font-semibold">{form.email}</span>. Cek juga folder spam.
                </p>
              </div>
            ) : (
              <div className="mb-6 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2 text-left">
                <AlertCircleIcon className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <p className="text-sm text-amber-700">
                  {success.email_error
                    ? `Email belum terkirim (${success.email_error}).`
                    : 'Email belum terkirim.'}{' '}
                  Simpan link tiket di bawah agar QR code bisa dibuka kembali.
                </p>
              </div>
            )}

            {/* Link tiket permanen */}
            <div className="mb-6 p-3 bg-slate-50 rounded-lg text-left">
              <p className="text-xs text-slate-500 mb-1">Link Tiket (simpan link ini)</p>
              <p className="text-xs font-mono text-slate-700 break-all mb-3">{ticketLink}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={copyTicketLink}>
                  <CopyIcon className="w-4 h-4 mr-1" />Salin Link
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={downloadQR}>
                  <DownloadIcon className="w-4 h-4 mr-1" />Download QR
                </Button>
              </div>
            </div>

            <Button onClick={() => navigate(`/ticket/${success.ticket_code}`)} className="w-full">
              Lihat Tiket
            </Button>
          </div>
        </div>
      </SiteShell>
    );
  }

  return (
    <SiteShell title={name}>
      <BookingLayout event={event}>
        <div className="site-form">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="site-h flex items-center gap-2 mb-3 text-lg hover:underline"
            style={{ color: 'var(--site-text)' }}
          >
            <ArrowLeftIcon className="w-4 h-4" />
            Kembali
          </button>
          <div>
            {/* Di luar periode registrasi: tampilkan info, bukan form */}
            {regWindow.state !== 'open' ? (
              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 flex items-start gap-3">
                <AlertCircleIcon className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
                <div className="text-sm">
                  <p className="font-semibold">
                    {regWindow.state === 'not_yet' ? 'Registrasi belum dibuka' : 'Registrasi sudah ditutup'}
                  </p>
                  <p className="mt-1">
                    {regWindow.state === 'not_yet'
                      ? `Pendaftaran dibuka mulai ${formatWib(regWindow.start)}.`
                      : `Pendaftaran ditutup sejak ${formatWib(regWindow.end)}.`}
                  </p>
                </div>
              </div>
            ) : (
            <div>
              <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2">
                <AlertCircleIcon className="w-4 h-4 text-slate-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-slate-600">
                  Satu email dan satu nomor HP hanya dapat mendaftar <strong>satu kali</strong> untuk event ini.
                </p>
              </div>
              <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
                {draftRestored && (
                  <div className="flex items-start justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                    <span>Isian sebelumnya dipulihkan. Isian form tersimpan otomatis di perangkat ini sampai pendaftaran selesai.</span>
                    <button type="button" onClick={resetDraft} className="shrink-0 font-semibold underline hover:text-blue-900">
                      Kosongkan form
                    </button>
                  </div>
                )}
                <Input 
                  label="Nama Lengkap" 
                  name="full_name" 
                  value={form.full_name} 
                  onChange={handleChange} 
                  error={errors.full_name}
                  placeholder="Masukkan nama lengkap"
                />
                <Input 
                  label="Email" 
                  name="email" 
                  type="email" 
                  value={form.email} 
                  onChange={handleChange} 
                  error={errors.email}
                  placeholder="email@contoh.com"
                />

                {/* Pilihan tipe peserta — hanya untuk Event Internal Astra */}
                {isInternalAstra && (
                  <div data-error={errors.attendee_type ? 'true' : undefined}>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Tipe Peserta <span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label
                        className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer transition-colors ${
                          form.attendee_type === 'karyawan'
                            ? 'border-[#002B5C] bg-blue-50'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="attendee_type"
                          value="karyawan"
                          checked={form.attendee_type === 'karyawan'}
                          onChange={handleChange}
                          className="mt-0.5"
                        />
                        <span className="flex-1">
                          <span className="block text-sm font-medium text-slate-800">Karyawan Astra</span>
                          <span className="block text-xs text-slate-500 mt-0.5">
                            Wajib menggunakan email dengan domain Astra.
                          </span>
                        </span>
                      </label>
                      <label
                        className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer transition-colors ${
                          form.attendee_type === 'pekerja_gedung'
                            ? 'border-[#002B5C] bg-blue-50'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="attendee_type"
                          value="pekerja_gedung"
                          checked={form.attendee_type === 'pekerja_gedung'}
                          onChange={handleChange}
                          className="mt-0.5"
                        />
                        <span className="flex-1">
                          <span className="block text-sm font-medium text-slate-800">Pekerja Gedung Astra</span>
                          <span className="block text-xs text-slate-500 mt-0.5">
                            Boleh menggunakan email apa saja.
                          </span>
                        </span>
                      </label>
                    </div>
                    {errors.attendee_type && (
                      <p className="mt-1 text-xs text-red-600">{errors.attendee_type}</p>
                    )}
                  </div>
                )}

                <Input 
                  label="No. HP" 
                  name="phone" 
                  value={form.phone} 
                  onChange={handleChange}
                  error={errors.phone}
                  placeholder="08xxxxxxxxxx"
                  required
                />
                {natalMode ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Asal Perusahaan"
                      name="organization"
                      value={form.organization}
                      onChange={handleChange}
                      placeholder="mis. PT Astra International"
                    />
                    <Input
                      label="Divisi"
                      name="division"
                      value={division}
                      onChange={(e) => setDivision(e.target.value)}
                      placeholder="Opsional"
                    />
                  </div>
                ) : (
                  <Input
                    label="Organisasi / Instansi"
                    name="organization"
                    value={form.organization}
                    onChange={handleChange}
                    placeholder="Nama organisasi atau instansi"
                    hint="Opsional"
                  />
                )}

                {natalMode ? (
                  <div className="pt-2 border-t border-slate-100">
                    <NatalParticipants
                      key={resetCount}
                      draftKey={`${draftKey}:editor`}
                      value={participants}
                      onChange={(next) => { setParticipants(next); setErrors((e) => ({ ...e, participants: '' })); }}
                      registrantName={form.full_name}
                      error={errors.participants}
                      anakLeft={anakLeft}
                      checkSignal={participantCheck}
                      onEditingChange={setEditingParticipant}
                    />
                  </div>
                ) : (
                /* Ticket Count */
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Jumlah Tiket</label>
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => adjustTicket(-1)}
                      disabled={form.ticket_count <= 1}
                      className="w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <MinusIcon className="w-4 h-4" />
                    </button>
                    <span className="text-xl font-semibold w-8 text-center">{form.ticket_count}</span>
                    <button
                      type="button"
                      onClick={() => adjustTicket(1)}
                      disabled={form.ticket_count >= maxPerPerson}
                      className="w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <PlusIcon className="w-4 h-4" />
                    </button>
                    <span className="text-sm text-slate-500">
                      {language === 'id' ? `Maks. ${maxPerPerson} tiket per orang` : `Max. ${maxPerPerson} tickets per person`}
                    </span>
                  </div>
                  {form.ticket_count > 1 && (
                    <p className="text-xs text-slate-500 mt-2">
                      {language === 'id'
                        ? `Setiap orang akan menerima ${form.ticket_count} QR code terpisah (satu per tiket).`
                        : `You will receive ${form.ticket_count} separate QR codes (one per ticket).`}
                    </p>
                  )}
                </div>
                )}

                {errors.submit && (
                  <div data-error="true" className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
                    {errors.submit}
                  </div>
                )}
                
                <BookingInfo event={event} />
                {flowEnabled(booking) && (
                  <button type="button" onClick={() => setFlowOpen(true)}
                    className="site-h text-lg underline flex items-center gap-1.5" style={{ color: 'var(--site-text)' }}>
                    {flowAccepted && <CheckIcon className="w-4 h-4" />}
                    {tx(booking.flow?.reopen, language, 'Lihat alur tiket')}
                  </button>
                )}
                <BookingConsents value={consents} onChange={(v) => { setConsents(v); setErrors((er) => ({ ...er, consent: '' })); }} error={errors.consent} />

                <SiteSubmit loading={submitting}>
                  {submitting ? 'Mendaftar...' : tx(booking?.submit, language, 'SUBMIT BOOKING')}
                </SiteSubmit>
              </form>
              <TicketFlowModal
                event={event}
                open={flowEnabled(booking) && flowOpen}
                onContinue={() => { setFlowAccepted(true); setFlowOpen(false); }}
              />
            </div>
            )}
          </div>
        </div>
      </BookingLayout>
    </SiteShell>
  );
}
