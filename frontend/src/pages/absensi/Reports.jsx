import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Select, Loading, toast } from '../../components/ui';
import { BarChartIcon, DownloadIcon, RefreshIcon, CheckCircleIcon, XCircleIcon, UsersIcon, FileTextIcon } from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { formatWib } from '../../utils/wib';

export default function AbsensiReports() {
  const [forms, setForms] = useState([]);
  const [formId, setFormId] = useState('');
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const fetchForms = useCallback(async (silent=false) => {
    if (!silent) setLoading(true);
    try {
      const res = await absensiApi.get('/attendance-forms');
      const list = res.data.data || [];
      setForms(list);
      if (!formId && list.length) setFormId(String(list[0].id));
    } catch (err) { if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat form'); }
    finally { setLoading(false); }
  }, []);
  const fetchDetail = useCallback(async (id) => {
    if (!id) { setDetail(null); return; }
    setDetailLoading(true);
    try {
      const res = await absensiApi.get(`/attendance-forms/${id}`);
      setDetail(res.data.data);
    } catch (err) { toast.error(err.response?.data?.message || 'Gagal memuat rekap'); }
    finally { setDetailLoading(false); }
  }, []);
  useEffect(() => { fetchForms(); }, [fetchForms]);
  useEffect(() => { if (formId) fetchDetail(formId); }, [formId, fetchDetail]);
  const handleExport = async () => {
    const f = detail?.form || forms.find((x) => String(x.id) === String(formId));
    if (!f) { toast.error('Pilih form dulu'); return; }
    setExporting(true);
    try {
      const rows = detail?.responses || [];
      const head = 'Nama,Username,Status,Catatan,Waktu (WIB)';
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [esc(`LAPORAN ABSENSI - ${f.title}`), esc(`Diunduh ${new Date().toLocaleString('id-ID')}`), '', head,
        ...rows.map((r) => [r.full_name, r.username, r.attendance_status === 'hadir' ? 'Hadir' : 'Tidak Hadir', r.note || '-', r.submitted_at || '-'].map(esc).join(',')),
      ];
      const blob = new Blob(["\uFEFF" + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `laporan-absensi-form-${f.id}.csv`; a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Laporan CSV diunduh');
    } finally { setExporting(false); }
  };
  const summary = detail?.form?.summary || forms.find((x) => String(x.id) === String(formId))?.summary || { hadir: 0, tidak_hadir: 0, total: 0 };
  const responses = detail?.responses || [];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div><h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2"><BarChartIcon className="w-6 h-6 text-[#002B5C]" />Laporan Absensi</h1>
        <p className="text-sm text-gray-500 mt-1">Rekap Form Absensi: hadir / tidak hadir (WIB)</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={formId} onChange={(e) => setFormId(e.target.value)} className="w-56">
            <option value="">Pilih form</option>
            {forms.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
          </Select>
          <Button variant="secondary" size="sm" onClick={() => { fetchForms(true); if (formId) fetchDetail(formId); }}><RefreshIcon className="w-4 h-4 mr-1" />Muat ulang</Button>
          <Button size="sm" loading={exporting} onClick={handleExport}><DownloadIcon className="w-4 h-4 mr-1" />Unduh CSV</Button>
        </div>
      </div>
      {loading && !forms.length ? (<div className="flex justify-center py-20"><Loading size="lg" /></div>) : !forms.length ? (
        <Card className="p-10 text-center"><FileTextIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
        <p className="text-gray-500 text-sm mb-3">Belum ada form absensi</p>
        <Link to="/absensi/attendance-forms" className="text-sm text-[#002B5C] font-semibold">Buat di menu Form Absensi</Link></Card>
      ) : (<>
        <div className="grid grid-cols-3 gap-4 mb-6">
          <Card className="p-4 text-center"><p className="text-2xl font-bold text-green-700">{summary.hadir || 0}</p><p className="text-xs text-gray-500">Hadir</p></Card>
          <Card className="p-4 text-center"><p className="text-2xl font-bold text-red-600">{summary.tidak_hadir || 0}</p><p className="text-xs text-gray-500">Tidak Hadir</p></Card>
          <Card className="p-4 text-center"><p className="text-2xl font-bold text-gray-900">{summary.total || 0}</p><p className="text-xs text-gray-500">Total Isi</p></Card>
        </div>
        <Card className="p-5">
          <h2 className="font-semibold text-gray-900 mb-4 inline-flex items-center gap-2"><UsersIcon className="w-4 h-4" />Daftar Pengisi</h2>
          {detailLoading ? (<div className="flex justify-center py-10"><Loading /></div>) : !responses.length ? (
            <p className="text-sm text-gray-500 text-center py-6">Belum ada yang mengisi form ini.</p>
          ) : (<div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-gray-500 border-b border-gray-100">
              <th className="py-2 font-semibold">Nama</th><th className="py-2 font-semibold">Status</th><th className="py-2 font-semibold">Waktu (WIB)</th>
            </tr></thead>
            <tbody className="divide-y divide-gray-50">
              {responses.map((r) => (<tr key={r.id}>
                <td className="py-2.5 pr-3"><p className="font-medium text-gray-900">{r.full_name}</p><p className="text-xs text-gray-400">@{r.username}</p></td>
                <td className="py-2.5">{r.attendance_status === 'hadir' ? (<span className="inline-flex items-center gap-1 text-green-700 text-xs font-semibold"><CheckCircleIcon className="w-4 h-4" />Hadir</span>) : (<span className="inline-flex items-center gap-1 text-red-600 text-xs font-semibold"><XCircleIcon className="w-4 h-4" />Tidak Hadir</span>)}</td>
                <td className="py-2.5 text-xs text-gray-500">{r.submitted_at ? formatWib(r.submitted_at, 'full') : '\u2014'}</td>
              </tr>))}
            </tbody>
          </table></div>)}
        </Card>
      </>)}
    </div>
  );
}
