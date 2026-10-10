import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Card, Button, Textarea, Loading, toast } from '../../components/ui';
import { FileTextIcon, CheckCircleIcon, XCircleIcon, LogOutIcon, ScanLineIcon, ClipboardListIcon } from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { useAbsensiAuthStore } from '../../hooks/useAbsensiAuth';
import { formatWib } from '../../utils/wib';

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
    setSubmitting(true);
    try {
      await absensiApi.post(`/attendance-forms/${id}/submit`, {
        attendance_status: status,
        note: note.trim() || null,
      });
      toast.success(status === 'hadir' ? 'Terima kasih! Kehadiran kamu terkonfirmasi.' : 'Konfirmasi tidak hadir tersimpan.');
      setMyResponse({ attendance_status: status, note: note.trim() || null });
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
              <Button type="submit" className="w-full" loading={submitting} disabled={!choice}>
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
