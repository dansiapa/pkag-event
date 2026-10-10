import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Card, Loading, Button, toast } from '../../components/ui';
import { UsersIcon, CheckCircleIcon, FileTextIcon, UtensilsIcon, BarChartIcon, ScanLineIcon, ClockIcon, RefreshIcon, ClipboardListIcon } from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { wibNowTime } from '../../utils/wib';

export default function AbsensiDashboard() {
  const [forms, setForms] = useState([]);
  const [consumption, setConsumption] = useState(null);
  const [memberTotal, setMemberTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [clock, setClock] = useState(wibNowTime());
  const fetchAll = useCallback(async (silent=false) => {
    if (!silent) setLoading(true);
    try {
      const [f, c, m] = await Promise.all([
        absensiApi.get('/attendance-forms'),
        absensiApi.get('/reports/consumption/overview'),
        absensiApi.get('/members?limit=1'),
      ]);
      setForms(f.data.data || []);
      setConsumption(c.data.data || null);
      setMemberTotal(m.data.pagination?.total ?? 0);
    } catch (err) { if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat dashboard'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { fetchAll(); }, [fetchAll]);
  useEffect(() => { const t = setInterval(() => setClock(wibNowTime()), 1000); return () => clearInterval(t); }, []);
  const openForms = forms.filter((x) => x.is_open);
  const totalHadir = forms.reduce((a,x) => a + (x.summary?.hadir || 0), 0);
  const stats = [
    { label: 'Total Anggota', value: memberTotal, icon: UsersIcon, bg: 'bg-blue-100', text: 'text-blue-600' },
    { label: 'Form Dibuka', value: openForms.length, icon: FileTextIcon, bg: 'bg-purple-100', text: 'text-purple-600' },
    { label: 'Konfirmasi Hadir', value: totalHadir, icon: CheckCircleIcon, bg: 'bg-green-100', text: 'text-green-600' },
    { label: 'Pengambilan Konsumsi', value: consumption?.total_taken ?? 0, icon: UtensilsIcon, bg: 'bg-orange-100', text: 'text-orange-600' },
  ];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div><h1 className="text-2xl font-bold text-gray-900">Dashboard Absensi</h1>
        <p className="text-sm text-gray-500 mt-1 inline-flex items-center gap-2"><ClockIcon className="w-4 h-4" /><span className="font-mono font-semibold text-gray-700">{clock} WIB</span><span className="text-gray-400">\u00b7 GMT+7</span></p></div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => fetchAll()}><RefreshIcon className="w-4 h-4 mr-1" />Muat ulang</Button>
          <Link to="/absensi/scan"><Button size="sm"><ScanLineIcon className="w-4 h-4 mr-1" />Scan</Button></Link>
        </div>
      </div>
      {loading && !forms.length && !consumption ? (<div className="flex justify-center py-20"><Loading size="lg" /></div>) : (<>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">{stats.map((s) => (
          <Card key={s.label} className="p-4"><div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-lg ${s.bg} flex items-center justify-center flex-shrink-0`}><s.icon className={`w-5 h-5 ${s.text}`} /></div>
            <div className="min-w-0"><p className="text-2xl font-bold text-gray-900">{s.value}</p><p className="text-xs text-gray-500 truncate">{s.label}</p></div>
          </div></Card>))}
        </div>
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="p-5"><div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900 inline-flex items-center gap-2"><FileTextIcon className="w-4 h-4" />Form Absensi Terbaru</h2>
            <Link to="/absensi/attendance-forms" className="text-xs text-[#002B5C] hover:underline">Kelola</Link></div>
            {!forms.length ? (<p className="text-sm text-gray-500 text-center py-6">Belum ada form. Buat di menu Form Absensi.</p>) : (
            <div className="space-y-2">{forms.slice(0,5).map((f) => (
              <Link key={f.id} to="/absensi/attendance-forms" className="flex items-center justify-between p-2 rounded-lg hover:bg-gray-50">
                <span className="text-sm font-medium text-gray-800 truncate pr-2">{f.title}</span>
                <span className="text-xs text-gray-500 whitespace-nowrap">{f.summary?.hadir ?? 0} hadir \u00b7 {f.summary?.tidak_hadir ?? 0} tidak</span>
              </Link>))}</div>)}
          </Card>
          <Card className="p-5"><div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900 inline-flex items-center gap-2"><UtensilsIcon className="w-4 h-4" />Konsumsi Teratas</h2>
            <Link to="/absensi/reports-consumption" className="text-xs text-[#002B5C] hover:underline">Laporan</Link></div>
            {!(consumption?.points?.length) ? (<p className="text-sm text-gray-500 text-center py-6">Belum ada titik konsumsi. Buat di menu Konsumsi.</p>) : (
            <div className="space-y-2">{consumption.points.slice(0,5).map((p) => (
              <div key={p.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-gray-50">
                <span className="text-sm font-medium text-gray-800 truncate pr-2">{p.name}</span>
                <span className="text-xs text-gray-500 whitespace-nowrap">{p.taken_count} diambil</span>
              </div>))}</div>)}
          </Card>
        </div>
        <div className="grid sm:grid-cols-2 gap-4 mt-6">
          <Link to="/absensi/reports"><Card className="p-4 flex items-center gap-3 hover:shadow"><BarChartIcon className="w-6 h-6 text-[#002B5C]" /><div><p className="font-semibold text-gray-900 text-sm">Laporan Absensi</p><p className="text-xs text-gray-500">Rekap form kehadiran + CSV</p></div></Card></Link>
          <Link to="/absensi/reports-consumption"><Card className="p-4 flex items-center gap-3 hover:shadow"><ClipboardListIcon className="w-6 h-6 text-[#002B5C]" /><div><p className="font-semibold text-gray-900 text-sm">Laporan Konsumsi</p><p className="text-xs text-gray-500">Rekap pengambilan + CSV</p></div></Card></Link>
        </div>
      </>)}
    </div>
  );
}
