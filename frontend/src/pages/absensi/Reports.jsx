import { useState, useEffect, useCallback } from 'react';
import { Button, Card, Select, Loading, toast } from '../../components/ui';
import {
  BarChartIcon, DownloadIcon, RefreshIcon, CheckCircleIcon, XCircleIcon, MapPinIcon, UsersIcon, FileTextIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { wibToday } from '../../utils/wib';

/** Label tipe anggota: Talent / Panitia & Talent / Panitia. */
const memberTypeLabel = (t) => ({
  talent: 'Talent',
  panitia_talent: 'Panitia & Talent',
  panitia: 'Panitia',
}[t] || 'Panitia');

/** Chip tanggal yang punya data absensi. */
function DatesChips({ dates, date, setDate }) {
  if (!dates.length) return null;
  return (
    <div className="flex flex-wrap gap-2 mb-4">
      <span className="text-xs text-gray-500 self-center inline-flex items-center gap-1">
        <FileTextIcon className="w-3.5 h-3.5" />Tanggal dengan data:
      </span>
      {dates.slice(0, 10).map((d) => (
        <button
          key={d}
          onClick={() => setDate(d)}
          className={`px-2.5 py-1 rounded-full text-xs font-mono transition-colors ${
            d === date ? 'bg-[#002B5C] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          {d}
        </button>
      ))}
    </div>
  );
}

/** Kartu ringkasan. */
function SummaryCards({ overview }) {
  const cards = [
    { label: 'Total Anggota', value: overview?.total_members ?? 0, icon: UsersIcon, bg: 'bg-blue-100', text: 'text-blue-600' },
    { label: 'Hadir', value: overview?.attended_members ?? 0, icon: CheckCircleIcon, bg: 'bg-green-100', text: 'text-green-600' },
    { label: 'Tidak Hadir', value: overview?.absent_members ?? 0, icon: XCircleIcon, bg: 'bg-red-100', text: 'text-red-600' },
    { label: 'Persentase', value: `${overview?.attendance_percent ?? 0}%`, icon: BarChartIcon, bg: 'bg-purple-100', text: 'text-purple-600' },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {cards.map((s) => (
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
  );
}

/** Rekap per titik + daftar belum absen. */
function DetailGrid({ loading, overview, byPoint, absent }) {
  if (loading && !overview) {
    return <div className="flex justify-center py-20"><Loading size="lg" /></div>;
  }
  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <Card className="p-5">
        <h2 className="font-semibold text-gray-900 mb-4 inline-flex items-center gap-2">
          <MapPinIcon className="w-4 h-4" />Rekap per Barcode/Titik
        </h2>
        {!byPoint.length ? (
          <p className="text-sm text-gray-500 text-center py-6">Belum ada titik absensi</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-100">
                  <th className="py-2 font-semibold">Titik</th>
                  <th className="py-2 font-semibold text-center">Hadir</th>
                  <th className="py-2 font-semibold text-center">Absen</th>
                  <th className="py-2 font-semibold text-center">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {byPoint.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5">
                      <p className="font-medium text-gray-900">{p.name}</p>
                      <p className="text-[11px] text-gray-400 font-mono">{p.code}</p>
                    </td>
                    <td className="py-2.5 text-center text-green-700 font-semibold">{p.attended}</td>
                    <td className="py-2.5 text-center text-red-600">{p.absent}</td>
                    <td className="py-2.5 text-center font-mono text-gray-700">{p.percent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="font-semibold text-gray-900 mb-4 inline-flex items-center gap-2">
          <XCircleIcon className="w-4 h-4 text-red-500" />Belum Absen
          <span className="text-xs font-normal text-gray-400">({absent.length} anggota)</span>
        </h2>
        {!absent.length ? (
          <div className="text-center py-8">
            <CheckCircleIcon className="w-10 h-10 text-green-500 mx-auto mb-2" />
            <p className="text-sm text-green-700 font-medium">Semua anggota sudah absen</p>
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto divide-y divide-gray-50">
            {absent.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-2">
                <div className="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center flex-shrink-0">
                  <XCircleIcon className="w-4 h-4 text-red-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{m.full_name}</p>
                  <p className="text-xs text-gray-500">
                    {[m.division, memberTypeLabel(m.member_type)].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export default function AbsensiReports() {
  const [date, setDate] = useState(wibToday());
  const [dates, setDates] = useState([]);
  const [pointFilter, setPointFilter] = useState('');
  const [points, setPoints] = useState([]);
  const [overview, setOverview] = useState(null);
  const [byPoint, setByPoint] = useState([]);
  const [absent, setAbsent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const q = `date=${date}`;
      const qp = pointFilter ? `${q}&point_id=${pointFilter}` : q;
      const [ov, bp, ab] = await Promise.all([
        absensiApi.get(`/reports/overview?${q}`),
        absensiApi.get(`/reports/by-point?${q}`),
        absensiApi.get(`/reports/absent?${qp}`),
      ]);
      setOverview(ov.data.data);
      setByPoint(bp.data.data || []);
      setAbsent(ab.data.data || []);
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat laporan');
    } finally {
      setLoading(false);
    }
  }, [date, pointFilter]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  useEffect(() => {
    absensiApi.get('/reports/dates')
      .then((res) => setDates(res.data.data || []))
      .catch(() => {});
    absensiApi.get('/points')
      .then((res) => setPoints(res.data.data || []))
      .catch(() => {});
  }, []);

  const handleExport = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({ date });
      if (pointFilter) params.set('point_id', pointFilter);
      const res = await absensiApi.get(`/reports/export?${params.toString()}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-absensi-${date}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Laporan CSV diunduh');
    } catch {
      toast.error('Gagal mengunduh laporan');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
            <BarChartIcon className="w-6 h-6 text-[#002B5C]" />Laporan Absensi
          </h1>
          <p className="text-sm text-gray-500 mt-1">{overview?.date_wib || `${date} WIB`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <Select value={pointFilter} onChange={(e) => setPointFilter(e.target.value)} className="w-48">
            <option value="">Semua titik (filter absen)</option>
            {points.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Button variant="secondary" size="sm" onClick={() => fetchAll()}>
            <RefreshIcon className="w-4 h-4 mr-1" />Muat ulang
          </Button>
          <Button size="sm" loading={exporting} onClick={handleExport}>
            <DownloadIcon className="w-4 h-4 mr-1" />Unduh CSV
          </Button>
        </div>
      </div>

      <DatesChips dates={dates} date={date} setDate={setDate} />
      <SummaryCards overview={overview} />
      <DetailGrid loading={loading} overview={overview} byPoint={byPoint} absent={absent} />
    </div>
  );
}
