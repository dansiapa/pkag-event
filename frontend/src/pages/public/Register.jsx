import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeftIcon, CheckIcon, CalendarIcon, MapPinIcon, MinusIcon, PlusIcon, CopyIcon, DownloadIcon, MailIcon, AlertCircleIcon } from '../../components/icons';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Navbar } from '../../components/Navbar';
import { Button, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

// Email yang domainnya tidak diizinkan. Daftar domain yang benar SENGAJA
// tidak ditampilkan ke peserta — cukup informasi bahwa email tidak bisa dipakai.
const EMAIL_NOT_ALLOWED_MSG = 'Email tidak dapat digunakan untuk event ini';

export default function Register() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { language } = useLanguageStore();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(null);
  const [errors, setErrors] = useState({});
  const [settings, setSettings] = useState({});
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', organization: '', ticket_count: 1, attendee_type: '' });
  // Prefix email yang diizinkan (diambil bila event membatasi prefix ATAU internal Astra)
  const [allowedPrefixes, setAllowedPrefixes] = useState([]);

  useEffect(() => {
    Promise.all([api.get(`/events/${slug}`), api.get('/settings')])
      .then(([e, s]) => {
        setEvent(e.data.data);
        setSettings(s.data.data || {});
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
  // Prefix email hanya diwajibkan untuk "Karyawan Astra" (bukan pekerja gedung),
  // atau bila event memang mencentang "Batasi Prefix Email".
  const requireEmailPrefix = !!event?.restrict_email || (isInternalAstra && form.attendee_type === 'karyawan');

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
    if (form.ticket_count > maxPerPerson) errs.submit = `Maksimal ${maxPerPerson} tiket per orang`;
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const res = await api.post('/registrations', { ...form, event_id: event.id });
      if (res.data.success) setSuccess(res.data.data);
    } catch (err) {
      const d = err.response?.data;
      const msg = d?.message || 'Gagal mendaftar';
      // Backend menandai field yang bentrok (email / nomor HP) supaya
      // pesannya muncul di kolom yang tepat, bukan sebagai pesan umum.
      const field = d?.data?.field;
      if (field === 'email') setErrors({ email: msg });
      else if (field === 'phone') setErrors({ phone: msg });
      else if (field === 'attendee_type') setErrors({ attendee_type: msg });
      else if (msg.includes('HP') || msg.includes('phone')) setErrors({ phone: msg });
      else setErrors({ submit: msg });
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
      <div className="min-h-screen bg-slate-50">
        <Navbar settings={settings} />
        <div className="pt-20 pb-12 px-4 flex items-center justify-center">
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
            {(success.qr_codes?.length > 1 || success.ticket_count > 1) && success.qr_codes ? (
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
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar settings={settings} />
      <div className="pt-20 pb-12 px-4">
        <div className="max-w-lg mx-auto">
          <button 
            onClick={() => navigate(-1)} 
            className="flex items-center gap-2 text-slate-500 hover:text-slate-900 mb-6 text-sm transition-colors"
          >
            <ArrowLeftIcon className="w-4 h-4" />
            Kembali
          </button>
          
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden animate-in">
            {/* Event Info Header */}
            <div className="bg-slate-50 px-6 py-4 border-b border-slate-100">
              <h1 className="font-bold text-slate-900 mb-2">{name}</h1>
              <div className="flex flex-wrap gap-4 text-sm text-slate-500">
                <div className="flex items-center gap-1.5">
                  <CalendarIcon className="w-4 h-4" />
                  {formatDate(event.event_date)}
                </div>
                {event.location && (
                  <div className="flex items-center gap-1.5">
                    <MapPinIcon className="w-4 h-4" />
                    {event.location}
                  </div>
                )}
              </div>
            </div>
            
            {/* Form */}
            <div className="p-6">
              <h2 className="font-semibold text-slate-900 mb-4">Data Pendaftaran</h2>
              <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2">
                <AlertCircleIcon className="w-4 h-4 text-slate-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-slate-600">
                  Satu email dan satu nomor HP hanya dapat mendaftar <strong>satu kali</strong> untuk event ini.
                </p>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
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
                  <div>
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
                <Input 
                  label="Organisasi / Instansi" 
                  name="organization" 
                  value={form.organization} 
                  onChange={handleChange}
                  placeholder="Nama organisasi atau instansi"
                  hint="Opsional"
                />
                
                {/* Ticket Count */}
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
                
                {errors.submit && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
                    {errors.submit}
                  </div>
                )}
                
                <Button type="submit" className="w-full" size="lg" loading={submitting}>
                  {submitting ? 'Mendaftar...' : 'Daftar Sekarang'}
                </Button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
