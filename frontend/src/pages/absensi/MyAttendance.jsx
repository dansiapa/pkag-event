import { useState, useEffect, useCallback } from 'react';
import { Card, Loading, toast } from '../../components/ui';
import {
  ClipboardListIcon, CheckCircleIcon, ClockIcon, RefreshIcon, ScanLineIcon,
  LogOutIcon,
} from '../../components/icons';
import { Link, useNavigate } from 'react-router-dom';
import absensiApi from '../../utils/absensiApi';
import { useAbsensiAuthStore } from '../../hooks/useAbsensiAuth';
import { formatWib } from '../../utils/wib';

export default function AbsensiMyAttendance() {
  const navigate = useNavigate();
  const { logout } = useAbsensiAuthStore();
  const [forms, setForms] = useState([]);
  const [consumption, setConsumption] = useState([]);
  const [summary, setSummary] = useState({ filled: 0, total_forms: 0, taken: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Absensi Saya kini = status pengisian Form Absensi + riwayat pengambilan
  // Konsumsi (menu Barcode Absensi lama dihapus).
  const fetchRecords = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await absensiApi.get('/attendance-forms/active');
      const list = res.data.data || [];
      setForms(list);
      const filled = list.filter((f) => f.my_response).length;
      setConsumption([]);
      setSummary({ filled, total_forms: list.length, taken: 0 });
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat riwayat absensi');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchRecords(); }, [fetchRecords]);

  /** Keluar dari modul absensi. */
  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await logout();
    navigate('/absensi/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-md mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-1">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
              <ClipboardListIcon className="w-6 h-6 text-[#002B5C]" />Absensi Saya
            </h1>
            <p className="text-sm text-gray-500 mt-1">Riwayat kehadiran kamu (WIB)</p>
          </div>
          <button
            onClick={() => fetchRecords(true)}
            className="p-2 rounded-lg text-gray-500 hover:text-[#002B5C] hover:bg-gray-100"
            title="Muat ulang"
          >
            <RefreshIcon className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Halaman berdiri sendiri (tanpa sidebar) — navigasi + logout */}
        <div className="flex items-center justify-between gap-2 mb-5">
          <Link
            to="/absensi/scan"
            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#002B5C] bg-white border-2 border-gray-200 rounded-lg hover:bg-gray-50"
          >
            <ScanLineIcon className="w-4 h-4" />
            Scan Konsumsi
          </Link>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-white bg-[#E31937] rounded-lg hover:bg-[#c41530] transition-colors disabled:opacity-50"
          >
            <LogOutIcon className="w-4 h-4" />
            {loggingOut ? 'Memproses...' : 'Keluar'}
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loading /></div>
        ) : !forms.length ? (
          <Card className="p-10 text-center">
            <ScanLineIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">Belum ada form absensi yang dibuka</p>
            <p className="text-xs text-gray-400 mt-1">
              Isi form absensi yang dibagikan panitia, lalu scan barcode konsumsi bila sudah konfirmasi Hadir.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Card className="p-4 text-center">
                <p className="text-2xl font-bold text-[#002B5C]">{summary.filled}</p>
                <p className="text-xs text-gray-500">Form sudah diisi</p>
              </Card>
              <Card className="p-4 text-center">
                <p className="text-2xl font-bold text-gray-900">{summary.total_forms}</p>
                <p className="text-xs text-gray-500">Form dibuka</p>
              </Card>
            </div>

            {forms.map((f) => (
              <Card key={f.id} className="p-4 flex items-center gap-3">
                <div className={`w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0 ${f.my_response ? 'bg-green-100' : 'bg-yellow-100'}`}>
                  <CheckCircleIcon className={`w-5 h-5 ${f.my_response ? 'text-green-600' : 'text-yellow-600'}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{f.title}</p>
                  <p className="text-xs text-gray-500 inline-flex items-center gap-1">
                    <ClockIcon className="w-3.5 h-3.5" />
                    {f.my_response
                      ? `Sudah isi: ${f.my_response.attendance_status === 'hadir' ? 'Hadir' : 'Tidak Hadir'}`
                      : 'Belum diisi — ketuk untuk isi'}
                  </p>
                </div>
                <Link
                  to={`/absensi/form/${f.id}`}
                  className="px-3 py-2 text-xs font-semibold text-white bg-[#002B5C] rounded-lg whitespace-nowrap"
                >
                  {f.my_response ? 'Lihat' : 'Isi'}
                </Link>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
