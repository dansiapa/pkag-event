import { useState, useEffect, useCallback } from 'react';
import { Button, Card, Select, Loading, toast } from '../../components/ui';
import { ClipboardListIcon, DownloadIcon, RefreshIcon, UsersIcon } from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { formatWib } from '../../utils/wib';

export default function AbsensiConsumptionReport() {
  const [pointFilter, setPointFilter] = useState('');
  const [points, setPoints] = useState([]);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const fetchAll = useCallback(async (silent=false) => {
    if (!silent) setLoading(true);
    try {
      const q = pointFilter ? `?point_id=${pointFilter}` : '';
      const [ov, pts] = await Promise.all([
        absensiApi.get(`/reports/consumption/overview${q}`),
        absensiApi.get('/consumption/points'),
      ]);
      setOverview(ov.data.data);
      setPoints(pts.data.data || []);
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat laporan konsumsi');
    } finally { setLoading(false); }
  }, [pointFilter]);
  useEffect(() => { fetchAll(); }, [fetchAll]);
  const handleExport = async () => {
    setExporting(true);
    try {
      const qs = pointFilter ? `?point_id=${pointFilter}` : '';
      const res = await absensiApi.get(`/reports/consumption/export${qs}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-konsumsi-${pointFilter ? `titik-${pointFilter}` : 'semua'}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Laporan konsumsi CSV diunduh');
    } catch { toast.error('Gagal mengunduh laporan konsumsi'); }
    finally { setExporting(false); }
  };
  const rows = overview?.points || [];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
            <ClipboardListIcon className="w-6 h-6 text-[#002B5C]" />Laporan Konsumsi
          </h1>
          <p className="text-sm text-gray-500 mt-1">{overview ? `${overview.total_taken} pengambilan · ${overview.total_pax ?? 0} pax di ${overview.total_points} titik` : 'Rekap pengambilan konsumsi (WIB)'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={pointFilter} onChange={(e) => setPointFilter(e.target.value)} className="w-52">
            <option value="">Semua titik</option>
            {points.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Button variant="secondary" size="sm" onClick={() => fetchAll()}><RefreshIcon className="w-4 h-4 mr-1" />Muat ulang</Button>
          <Button size="sm" loading={exporting} onClick={handleExport}><DownloadIcon className="w-4 h-4 mr-1" />Unduh CSV</Button>
        </div>
      </div>
      {loading && !overview ? (<div className="flex justify-center py-20"><Loading size="lg" /></div>) : (<>
        <div className="grid grid-cols-2 gap-4 mb-6">
          <Card className="p-4"><p className="text-2xl font-bold text-gray-900">{overview?.total_points ?? 0}</p><p className="text-xs text-gray-500">Titik konsumsi</p></Card>
          <Card className="p-4"><p className="text-2xl font-bold text-gray-900">{overview?.total_taken ?? 0}</p><p className="text-xs text-gray-500">Total pengambilan</p></Card>
          <Card className="p-4"><p className="text-2xl font-bold text-gray-900">{overview?.total_pax ?? 0}</p><p className="text-xs text-gray-500">Total pax konsumsi</p></Card>
        </div>
        <Card className="p-5">
          <h2 className="font-semibold text-gray-900 mb-4">Rekap per Titik Konsumsi</h2>
          {!rows.length ? (<p className="text-sm text-gray-500 text-center py-6">Belum ada titik konsumsi — buat di menu Konsumsi.</p>) : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-gray-500 border-b border-gray-100">
                <th className="py-2 font-semibold">Titik</th><th className="py-2 font-semibold">Kode</th>
                <th className="py-2 font-semibold text-right">Diambil</th><th className="py-2 font-semibold text-right">Pax</th><th className="py-2 font-semibold text-right">Terakhir (WIB)</th><th className="py-2 font-semibold text-right">Status</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {rows.map((r) => (<tr key={r.id}>
                  <td className="py-2.5 pr-3 font-medium text-gray-900">{r.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs text-gray-500">{r.code}</td>
                  <td className="py-2.5 text-right font-bold text-gray-900">{r.taken_count}</td>
                  <td className="py-2.5 text-right font-bold text-gray-900">{r.total_pax ?? 0}</td>
                  <td className="py-2.5 text-right text-xs text-gray-500">{r.last_taken ? formatWib(r.last_taken, 'full') : '\u2014'}</td>
                  <td className="py-2.5 text-right">{r.is_active ? (<span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-[11px] font-medium">BUKA</span>) : (<span className="px-2 py-0.5 bg-gray-200 text-gray-600 rounded-full text-[11px] font-medium">TUTUP</span>)}</td>
                </tr>))}
              </tbody>
            </table></div>
          )}
        </Card>
      </>)}
    </div>
  );
}
