import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Card, Loading, Button, toast } from '../../components/ui';
import {
  UsersIcon, CheckCircleIcon, XCircleIcon, MapPinIcon,
  BarChartIcon, ScanLineIcon, ClockIcon, RefreshIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { wibNowTime, wibToday, formatWib } from '../../utils/wib';

const REFRESH_MS = 15000;

export default function AbsensiDashboard() {
  const [date, setDate] = useState(wibToday());
  const [overview, setOverview] = useState(null);
  const [byPoint, setByPoint] = useState([]);
  const [live, setLive] = useState([]);
  const [loading, setLoading] = useState(true);
  const [clock, setClock] = useState(wibNowTime());

  const fetchAll = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [ov, bp, lv] = await Promise.all([
        absensiApi.get(`/reports/overview?date=${date}`),
        absensiApi.get(`/reports/by-point?date=${date}`),
        absensiApi.get(`/attendance/live?date=${date}&limit=15`),
      ]);
      setOverview(ov.data.data);
      setByPoint(bp.data.data || []);
      setLive(lv.data.data || []);
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAll(); /* eslint-disable-next-line */ }, [date]);

  // Jam WIB berjalan + auto-refresh data kehadiran
  useEffect(() => {
    const clockTimer = setInterval(() => setClock(wibNowTime()), 1000);
    const dataTimer = setInterval(() => fetchAll(true), REFRESH_MS);
    return () => { clearInterval(clockTimer); clearInterval(dataTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const stats = [
    { label: 'Total Anggota', value: overview?.total_members ?? 0, icon: UsersIcon, bg: 'bg-blue-100', text: 'text-blue-600' },
    { label: 'Sudah Absen', value: overview?.attended_members ?? 0, icon: CheckCircleIcon, bg: 'bg-green-100', text: 'text-green-600' },
    { label: 'Belum Absen', value: overview?.absent_members ?? 0, icon: XCircleIcon, bg: 'bg-red-100', text: 'text-red-600' },
    { label: 'Titik Aktif', value: overview?.total_points ?? 0, icon: MapPinIcon, bg: 'bg-purple-100', text: 'text-purple-600' },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard Absensi</h1>
          <p className="text-sm text-gray-500 mt-1 inline-flex items-center gap-2">
            <ClockIcon className="w-4 h-4" />
            <span className="font-mono font-semibold text-gray-700">{clock} WIB</span>
            <span className="text-gray-400">· GMT+7</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <Button variant="secondary" size="sm" onClick={() => fetchAll()}>
            <RefreshIcon className="w-4 h-4 mr-1" />Muat ulang
          </Button>
          <Link to="/absensi/scan">
            <Button size="sm"><ScanLineIcon className="w-4 h-4 mr-1" />Scan</Button>
          </Link>
        </div>
      </div>

      {loading && !overview ? (
        <div className="flex justify-center py-20"><Loading size="lg" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {stats.map((s) => (
              <Card key={s.label} className="p-4">
                <div className="flex items-center gap-3">
                  <div className={`w-11 h-11 rounded-lg ${s.bg} flex items-center justify-center flex-shrink-0`}>
                    <s.icon className={`w-5 h-5 ${s.text}`} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-2xl font-bold text-gray-900">{s.value}</p>
                    <p className="text-xs text-gray-500 truncate">{s.label}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Card className="p-5 mb-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-gray-700">Persentase Kehadiran</span>
              <span className="text-2xl font-bold text-[#002B5C]">{overview?.attendance_percent ?? 0}%</span>
            </div>
            <div className="h-3 bg-gray-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#002B5C] to-[#E31937] transition-all duration-500"
                style={{ width: `${Math.min(100, overview?.attendance_percent || 0)}%` }}
              />
            </div>
            <p className="text-xs text-gray-500 mt-2">
              {overview?.attended_members ?? 0} dari {overview?.total_members ?? 0} anggota terdaftar
              {' '}pada {overview?.date_wib || date}
            </p>
          </Card>

          {renderPointAndLive()}
          {renderHourChart()}
        </>
      )}
    </div>
  );
}

  /** Kartu rekap per titik + daftar kehadiran terbaru (live). */
  function renderPointAndLive() {
    return (
      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900 inline-flex items-center gap-2">
              <MapPinIcon className="w-4 h-4" />Kehadiran per Barcode/Titik
            </h2>
            <Link to="/absensi/reports" className="text-xs text-[#002B5C] hover:underline">
              Lihat detail
            </Link>
          </div>

          {!byPoint.length ? (
            <p className="text-sm text-gray-500 text-center py-6">
              Belum ada titik absensi. Buat di menu Titik &amp; Barcode.
            </p>
          ) : (
            <div className="space-y-3">
              {byPoint.slice(0, 6).map((p) => (
                <div key={p.id}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="font-medium text-gray-800 truncate pr-2">{p.name}</span>
                    <span className="text-gray-600 font-mono text-xs whitespace-nowrap">
                      {p.attended}/{p.total_members}
                    </span>
                  </div>
                  <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${p.percent >= 75 ? 'bg-green-500' : p.percent >= 40 ? 'bg-yellow-500' : 'bg-red-400'}`}
                      style={{ width: `${Math.min(100, p.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold text-gray-900 mb-4 inline-flex items-center gap-2">
            <BarChartIcon className="w-4 h-4" />Absensi Terbaru
            <span className="text-[10px] font-normal text-gray-400">(auto-refresh 15s)</span>
          </h2>

          {!live.length ? (
            <p className="text-sm text-gray-500 text-center py-6">Belum ada absensi pada tanggal ini</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {live.map((r) => (
                <div key={r.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50">
                  <div className="w-9 h-9 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                    <CheckCircleIcon className="w-4 h-4 text-green-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{r.full_name}</p>
                    <p className="text-xs text-gray-500 truncate">
                      {r.point_name}
                      {r.division ? ` · ${r.division}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-gray-500 whitespace-nowrap">
                    {formatWib(r.scanned_at, 'time')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    );
  }

  /** Grafik batang sebaran jam absensi (WIB). */
  function renderHourChart() {
    const byHour = overview?.by_hour || [];
    if (!byHour.length) return null;
    const max = Math.max(...byHour.map((h) => h.count), 1);

    return (
      <Card className="p-5 mt-6">
        <h2 className="font-semibold text-gray-900 mb-4">Sebaran Jam Absensi (WIB)</h2>
        <div className="flex items-end gap-1 h-32">
          {byHour.map((h) => {
            const height = Math.max(6, (h.count / max) * 100);
            return (
              <div key={h.hour} className="flex-1 flex flex-col items-center justify-end h-full">
                <span className="text-[10px] text-gray-500 mb-1">{h.count}</span>
                <div className="w-full bg-[#002B5C] rounded-t" style={{ height: `${height}%` }} />
                <span className="text-[9px] text-gray-400 mt-1">{String(h.hour).replace(':00', '')}</span>
              </div>
            );
          })}
        </div>
      </Card>
    );
  }
}
