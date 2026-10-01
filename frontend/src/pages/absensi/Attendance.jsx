import { useState, useEffect, useCallback } from 'react';
import { Button, Card, Input, Select, Modal, Loading, toast } from '../../components/ui';
import {
  ClipboardListIcon, RefreshIcon, DownloadIcon, PlusIcon, SearchIcon, UsersIcon, XCircleIcon, CheckCircleIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { wibToday, formatWib } from '../../utils/wib';

/** Label tipe anggota: Talent / Panitia & Talent / Panitia. */
const memberTypeLabel = (t) => ({
  talent: 'Talent',
  panitia_talent: 'Panitia & Talent',
  panitia: 'Panitia',
}[t] || 'Panitia');

/** Tab daftar record kehadiran. */
function RecordsTab({ search, setSearch, pointFilter, setPointFilter, points, fetchRecords, loading, records, pagination, page, setPage, setUndoTarget }) {
  return (
    <>
      <Card className="p-4 mb-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <SearchIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Cari nama anggota..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="pl-9"
            />
          </div>
          <Select value={pointFilter} onChange={(e) => { setPointFilter(e.target.value); setPage(1); }} className="w-52">
            <option value="">Semua titik</option>
            {points.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Button variant="secondary" size="md" onClick={() => fetchRecords()}>
            <RefreshIcon className="w-4 h-4" />
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16"><Loading /></div>
        ) : !records.length ? (
          <p className="text-sm text-gray-500 text-center py-16">Belum ada kehadiran pada tanggal ini</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-gray-600">
                  <th className="px-4 py-3 font-semibold">Anggota</th>
                  <th className="px-4 py-3 font-semibold">Titik</th>
                  <th className="px-4 py-3 font-semibold">Waktu (WIB)</th>
                  <th className="px-4 py-3 font-semibold">Metode</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{r.full_name}</p>
                      <p className="text-xs text-gray-500">
                        {[r.division, memberTypeLabel(r.member_type)].filter(Boolean).join(' · ')}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{r.point_name}</td>
                    <td className="px-4 py-3 font-mono text-gray-700">{formatWib(r.scanned_at, 'time')}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        r.method === 'manual' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
                      }`}>
                        {r.method === 'manual' ? 'Manual' : 'Scan'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setUndoTarget(r)}
                        className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50"
                        title="Batalkan kehadiran"
                      >
                        <XCircleIcon className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination.total_pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
            <span className="text-xs text-gray-500">Halaman {pagination.page} dari {pagination.total_pages}</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
              <Button variant="secondary" size="xs" disabled={page >= pagination.total_pages} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

/** Tab matriks anggota Ã— titik. */
function MatrixTab({ matrix, date }) {
  if (!matrix) {
    return <div className="flex justify-center py-16"><Loading text="Memuat matriks..." /></div>;
  }

  const { members: rows = [], points: cols = [] } = matrix;
  if (!rows.length) {
    return (
      <Card className="p-10 text-center">
        <UsersIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
        <p className="text-gray-500 text-sm">Belum ada anggota untuk ditampilkan</p>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="px-4 py-3 text-left font-semibold text-gray-600 sticky left-0 bg-gray-50">Anggota</th>
              {cols.map((c) => (
                <th key={c.id} className="px-3 py-3 text-center font-semibold text-gray-600 min-w-[110px]">
                  <span className="block truncate" title={c.name}>{c.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.user_id} className="hover:bg-gray-50">
                <td className="px-4 py-2.5 sticky left-0 bg-white">
                  <p className="font-medium text-gray-900 whitespace-nowrap">{row.full_name}</p>
                  <p className="text-xs text-gray-400">{row.division || '-'}</p>
                </td>
                {cols.map((c) => {
                  const cell = (row.attendance || {})[c.id];
                  return (
                    <td key={c.id} className="px-3 py-2.5 text-center">
                      {cell ? (
                        <span className="inline-flex flex-col items-center">
                          <CheckCircleIcon className="w-5 h-5 text-green-600" />
                          <span className="text-[10px] font-mono text-gray-500">{formatWib(cell, 'time')}</span>
                        </span>
                      ) : (
                        <span className="inline-block w-2 h-2 rounded-full bg-gray-200" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-3 text-xs text-gray-400 border-t border-gray-100">
        Matriks tanggal {date} WIB — anggota × titik absensi
      </p>
    </Card>
  );
}

/** Modal pencatatan manual oleh koordinator. */
function ManualModal({ manualOpen, setManualOpen, handleManualSubmit, memberSearch, setMemberSearch, fetchMembers, members, form, setForm, points, saving }) {
  return (
    <Modal isOpen={manualOpen} onClose={() => setManualOpen(false)} title="Catat Kehadiran Manual">
      <form onSubmit={handleManualSubmit} className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Cari &amp; pilih anggota *</label>
          <Input
            placeholder="Ketik nama untuk mencari..."
            value={memberSearch}
            onChange={(e) => {
              setMemberSearch(e.target.value);
              fetchMembers(e.target.value);
            }}
          />
          <div className="mt-2 max-h-40 overflow-y-auto border rounded-lg divide-y divide-gray-100">
            {members.map((m) => (
              <button
                type="button"
                key={m.id}
                onClick={() => setForm({ ...form, user_id: m.id })}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-gray-50 ${
                  Number(form.user_id) === m.id ? 'bg-[#002B5C]/5 font-semibold' : ''
                }`}
              >
                {m.full_name}
                <span className="text-xs text-gray-400 ml-2">
                  {[m.division, memberTypeLabel(m.member_type)].filter(Boolean).join(' · ')}
                </span>
              </button>
            ))}
            {!members.length && (
              <p className="px-3 py-2 text-xs text-gray-400">Tidak ada anggota cocok</p>
            )}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Titik absensi *</label>
          <Select required value={form.point_id} onChange={(e) => setForm({ ...form, point_id: e.target.value })}>
            <option value="">— Pilih titik —</option>
            {points.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Catatan</label>
          <Input
            placeholder="mis. barcode rusak, dicatat oleh koordinator"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
        </div>
        <p className="text-xs text-gray-400">Waktu dicatat otomatis memakai jam WIB saat ini.</p>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => setManualOpen(false)}>Batal</Button>
          <Button type="submit" loading={saving}>Catat</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Modal konfirmasi batalkan kehadiran. */
function UndoModal({ undoTarget, setUndoTarget, saving, handleUndo }) {
  return (
    <Modal isOpen={!!undoTarget} onClose={() => setUndoTarget(null)} title="Batalkan Kehadiran" size="sm">
      <p className="text-sm text-gray-600">
        Batalkan kehadiran <strong>{undoTarget?.full_name}</strong> di titik{' '}
        <strong>{undoTarget?.point_name}</strong>
        {undoTarget?.scanned_at ? ` (${formatWib(undoTarget.scanned_at, 'time')})` : ''}?
      </p>
      <div className="flex justify-end gap-2 mt-4">
        <Button variant="secondary" onClick={() => setUndoTarget(null)}>Batal</Button>
        <Button variant="danger" loading={saving} onClick={handleUndo}>Ya, Batalkan</Button>
      </div>
    </Modal>
  );
}

export default function AbsensiAttendance() {
  const [tab, setTab] = useState('records');
  const [date, setDate] = useState(wibToday());
  const [points, setPoints] = useState([]);
  const [pointFilter, setPointFilter] = useState('');
  const [search, setSearch] = useState('');
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [manualOpen, setManualOpen] = useState(false);
  const [members, setMembers] = useState([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [form, setForm] = useState({ user_id: '', point_id: '', note: '' });
  const [saving, setSaving] = useState(false);
  const [undoTarget, setUndoTarget] = useState(null);
  const [matrix, setMatrix] = useState(null);

  useEffect(() => {
    absensiApi.get('/points')
      .then((res) => setPoints(res.data.data || []))
      .catch(() => {});
  }, []);

  const fetchRecords = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams({ date, page: String(page), limit: '25' });
      if (pointFilter) params.set('point_id', pointFilter);
      if (search) params.set('search', search);
      const res = await absensiApi.get(`/attendance/records?${params.toString()}`);
      setRecords(res.data.data || []);
      if (res.data.pagination) setPagination(res.data.pagination);
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat kehadiran');
    } finally {
      setLoading(false);
    }
  }, [date, page, pointFilter, search]);

  useEffect(() => { fetchRecords(); }, [fetchRecords]);

  const fetchMatrix = useCallback(async () => {
    try {
      const res = await absensiApi.get(`/attendance/matrix?date=${date}`);
      setMatrix(res.data.data);
    } catch {
      toast.error('Gagal memuat matriks kehadiran');
    }
  }, [date]);

  useEffect(() => {
    if (tab === 'matrix') fetchMatrix();
  }, [tab, fetchMatrix]);

  const fetchMembers = useCallback(async (q = '') => {
    try {
      const params = new URLSearchParams({ limit: '10' });
      if (q) params.set('search', q);
      const res = await absensiApi.get(`/members?${params.toString()}`);
      setMembers(res.data.data || []);
    } catch { /* abaikan */ }
  }, []);

  const openManual = () => {
    setForm({ user_id: '', point_id: '', note: '' });
    setMemberSearch('');
    setManualOpen(true);
    fetchMembers();
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!form.user_id || !form.point_id) {
      toast.error('Pilih anggota dan titik absensi');
      return;
    }
    setSaving(true);
    try {
      const res = await absensiApi.post('/attendance/manual', {
        user_id: Number(form.user_id),
        point_id: Number(form.point_id),
        note: form.note,
      });
      toast.success(res.data.message || 'Kehadiran dicatat manual');
      setManualOpen(false);
      fetchRecords(true);
      if (tab === 'matrix') fetchMatrix();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mencatat kehadiran');
    } finally {
      setSaving(false);
    }
  };

  const handleUndo = async () => {
    if (!undoTarget) return;
    setSaving(true);
    try {
      await absensiApi.post('/attendance/undo', { record_id: undoTarget.id });
      toast.success('Kehadiran dibatalkan');
      setUndoTarget(null);
      fetchRecords(true);
      if (tab === 'matrix') fetchMatrix();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal membatalkan');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({ date });
      if (pointFilter) params.set('point_id', pointFilter);
      const res = await absensiApi.get(`/reports/export?${params.toString()}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `absensi-${date}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('CSV diunduh');
    } catch {
      toast.error('Gagal mengunduh CSV');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
            <ClipboardListIcon className="w-6 h-6 text-[#002B5C]" />Kehadiran
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {pagination.total} record pada {formatWib(`${date} 00:00:00`, 'date')} (WIB)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => { setDate(e.target.value); setPage(1); }}
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <Button variant="secondary" size="sm" loading={exporting} onClick={handleExport}>
            <DownloadIcon className="w-4 h-4 mr-1" />CSV
          </Button>
          <Button size="sm" onClick={openManual}>
            <PlusIcon className="w-4 h-4 mr-1" />Catat Manual
          </Button>
        </div>
      </div>

      {/* Tab */}
      <div className="flex gap-1 mb-4 bg-gray-100 rounded-lg p-1 w-fit">
        {[
          { key: 'records', label: 'Daftar Kehadiran' },
          { key: 'matrix', label: 'Matriks' },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
              tab === t.key ? 'bg-white text-[#002B5C] shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'records' && (
        <RecordsTab
          search={search} setSearch={setSearch} pointFilter={pointFilter} setPointFilter={setPointFilter}
          points={points} fetchRecords={fetchRecords} loading={loading} records={records}
          pagination={pagination} page={page} setPage={setPage} setUndoTarget={setUndoTarget}
        />
      )}
      {tab === 'matrix' && <MatrixTab matrix={matrix} date={date} />}

      <ManualModal
        manualOpen={manualOpen} setManualOpen={setManualOpen} handleManualSubmit={handleManualSubmit}
        memberSearch={memberSearch} setMemberSearch={setMemberSearch} fetchMembers={fetchMembers}
        members={members} form={form} setForm={setForm} points={points} saving={saving}
      />
      <UndoModal undoTarget={undoTarget} setUndoTarget={setUndoTarget} saving={saving} handleUndo={handleUndo} />
    </div>
  );
}
