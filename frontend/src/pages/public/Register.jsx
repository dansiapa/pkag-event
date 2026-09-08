import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Calendar, MapPin } from 'lucide-react';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Navbar } from '../../components/Navbar';
import { Button, Input, Loading } from '../../components/ui';
import api from '../../utils/api';

export default function Register() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { language } = useLanguageStore();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(null);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', organization: '' });

  useEffect(() => {
    api.get(`/events/${slug}`)
      .then(res => setEvent(res.data.data))
      .catch(() => navigate('/events'))
      .finally(() => setLoading(false));
  }, [slug, navigate]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: '' });
  };

  const validate = () => {
    const errs = {};
    if (!form.full_name.trim()) errs.full_name = 'Nama wajib diisi';
    if (!form.email.trim()) errs.email = 'Email wajib diisi';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Format email tidak valid';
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
      const msg = err.response?.data?.message || 'Gagal mendaftar';
      if (msg.includes('already')) setErrors({ email: 'Email sudah terdaftar untuk event ini' });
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

  if (success) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar />
        <div className="pt-20 pb-12 px-4 flex items-center justify-center">
          <div className="bg-white rounded-xl border border-slate-200 p-8 max-w-md w-full text-center animate-in">
            <div className="w-14 h-14 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Check className="w-7 h-7 text-emerald-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 mb-1">Pendaftaran Berhasil!</h2>
            <p className="text-slate-500 mb-6">Tiket Anda sudah siap</p>
            <div className="bg-slate-50 rounded-lg p-4 mb-6">
              <p className="text-xs text-slate-500 mb-1">Kode Tiket</p>
              <p className="font-mono text-xl font-bold text-blue-600">{success.ticket_code}</p>
            </div>
            {success.qr_code && (
              <div className="mb-6">
                <img src={success.qr_code} alt="QR Code" className="mx-auto w-44 h-44 rounded-lg" />
              </div>
            )}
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
      <Navbar />
      <div className="pt-20 pb-12 px-4">
        <div className="max-w-lg mx-auto">
          <button 
            onClick={() => navigate(-1)} 
            className="flex items-center gap-2 text-slate-500 hover:text-slate-900 mb-6 text-sm transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali
          </button>
          
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden animate-in">
            {/* Event Info Header */}
            <div className="bg-slate-50 px-6 py-4 border-b border-slate-100">
              <h1 className="font-bold text-slate-900 mb-2">{name}</h1>
              <div className="flex flex-wrap gap-4 text-sm text-slate-500">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />
                  {formatDate(event.event_date)}
                </div>
                {event.location && (
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-4 h-4" />
                    {event.location}
                  </div>
                )}
              </div>
            </div>
            
            {/* Form */}
            <div className="p-6">
              <h2 className="font-semibold text-slate-900 mb-4">Data Pendaftaran</h2>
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
                <Input 
                  label="No. Telepon" 
                  name="phone" 
                  value={form.phone} 
                  onChange={handleChange}
                  placeholder="08xxxxxxxxxx"
                  hint="Opsional"
                />
                <Input 
                  label="Organisasi / Instansi" 
                  name="organization" 
                  value={form.organization} 
                  onChange={handleChange}
                  placeholder="Nama organisasi atau instansi"
                  hint="Opsional"
                />
                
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
