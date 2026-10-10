import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Button, Modal, Input, Textarea, Loading, toast } from '../../components/ui';
import {
  MenuIcon, PlusIcon, TrashIcon, RefreshIcon, QrCodeIcon, UsersIcon,
  MapPinIcon, DownloadIcon, EditIcon, CheckCircleIcon, XCircleIcon,
  LogOutIcon, ClipboardListIcon, ScanLineIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { formatWib } from '../../utils/wib';

// Halaman staff (koordinator/admin): kelola titik konsumsi, print barcode,
// dan lihat riwayat pengambilan. Anggota memindai barcode dari halaman absensi.
export default function AbsensiConsumption() {
  const navigate = useNavigate();
  const [points, setPoints] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [logsLoading, setLogsLoading] = useState(false);
  // Izin khusus scan: user yang boleh scan meski tidak hadir (diisi admin)
  const [allowances, setAllowances] = useState([]);
  const [allowQ, setAllowQ] = useState('');
  const [allowResults, setAllowResults] = useState([]);
  const [allowUser, setAllowUser] = useState(null);
  const [allowNote, setAllowNote] = useState('');

  const fetchAllowances = async (pointId) => {
    try {
      const res = await absensiApi.get(`/consumption/allowances?point_id=${pointId}`);
      setAllowances(res.data.data || []);
    } catch { setAllowances([]); }
  };

  const emptyDraft = { name: '', description: '', is_active: true };
  const [draft, setDraft] = useState(emptyDraft);

  const fetchPoints = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await absensiApi.get('/consumption/points');
      setPoints(res.data.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat titik konsumsi');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const fetchLogs = useCallback(async (pointId = null) => {
    setLogsLoading(true);
    try {
      const params = pointId ? `?point_id=${pointId}` : '';
      const res = await absensiApi.get(`/consumption/logs${params}`);
      setLogs(res.data.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat riwayat');
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => { fetchPoints(); }, [fetchPoints]);
  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  const openDetail = async (id) => {
    setDetailLoading(true);
    setDetail({ point: null, logs: [] });
    setAllowances([]);
    try {
      const res = await absensiApi.get(`/consumption/points/${id}`);
      setDetail({ point: res.data.data });
      fetchLogs(id);
      fetchAllowances(id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat titik');
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!draft.name.trim()) { toast.error('Nama titik konsumsi wajib diisi'); return; }
    setSaving(true);
    try {
      await absensiApi.post('/consumption/points', {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        is_active: draft.is_active,
      });
      toast.success('Titik konsumsi dibuat');
      setShowCreate(false);
      setDraft(emptyDraft);
      fetchPoints(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal membuat titik');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (p) => {
    try {
      const res = await absensiApi.post(`/consumption/points/${p.id}/toggle`);
      toast.success(res.data.message);
      fetchPoints(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah status');
    }
  };

  const handleDelete = async (p) => {
    if (!confirm(`Hapus titik "${p.name}" beserta seluruh riwayat pengambilannya? Tindakan ini permanen.`)) return;
    try {
      await absensiApi.delete(`/consumption/points/${p.id}`);
      toast.success('Titik konsumsi dihapus');
      fetchPoints(true);
      setLogs([]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus titik');
    }
  };

  const handleRegenerateCode = async (p) => {
    if (!confirm(`Ganti barcode titik "${p.name}"? Cetak ulang barcode baru.`)) return;
    try {
      const res = await absensiApi.post(`/consumption/points/${p.id}/regenerate-code`);
      toast.success(res.data.message);
      fetchPoints(true);
      openDetail(p.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengganti barcode');
    }
  };

  const handleManualTake = async (p, userId, fullName) => {
    const note = prompt('Catatan (opsional) untuk pengambilan manual:');
    if (note === null) return;
    try {
      // Endpoint manual: POST /consumption/manual { point_id, user_id, note }
      await absensiApi.post('/consumption/manual', { point_id: p.id, user_id: userId, note: note.trim() || null });
      toast.success('Pengambilan manual dicatat');
      fetchPoints(true);
      openDetail(p.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mencatat pengambilan');
    }
  };

  // Cari anggota untuk diberi izin khusus scan (bisa scan meski tidak hadir)
  const searchAllowUser = async () => {
    if (!allowQ.trim()) { setAllowResults([]); return; }
    try {
      const res = await absensiApi.get(`/members?search=${encodeURIComponent(allowQ.trim())}&limit=10`);
      setAllowResults(res.data.data || []);
    } catch { toast.error('Gagal mencari anggota'); }
  };

  const grantAllowance = async () => {
    if (!detail?.point?.id || !allowUser) { toast.error('Pilih anggota dulu'); return; }
    try {
      const res = await absensiApi.post('/consumption/allowances', {
        point_id: detail.point.id, user_id: allowUser.id, note: allowNote.trim() || null,
      });
      toast.success(res.data.message);
      setAllowUser(null); setAllowQ(''); setAllowResults([]); setAllowNote('');
      fetchAllowances(detail.point.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memberi izin');
    }
  };

  const revokeAllowance = async (id) => {
    if (!confirm('Cabut izin khusus ini? User tidak bisa scan lagi kecuali hadir.')) return;
    try {
      await absensiApi.delete(`/consumption/allowances/${id}`);
      toast.success('Izin khusus dicabut');
      if (detail?.point?.id) fetchAllowances(detail.point.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mencabut izin');
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div className="animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
            <QrCodeIcon className="w-6 h-6 text-[#002B5C]" />Konsumsi
          </h1>
            <p className="text-sm text-gray-500 mt-1">Kelola titik konsumsi &amp; barcode. KETAT: hanya yang Hadir yang bisa scan — kecuali diberi izin khusus.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => fetchPoints(true)} loading={refreshing}><RefreshIcon className="w-4 h-4 mr-2" />Muat Ulang</Button>
          <Button onClick={() => setShowCreate(true)}><PlusIcon className="w-4 h-4 mr-2" />Buat Titik</Button>
        </div>
      </div>

      {points.length === 0 ? (
        <Card className="p-10 text-center">
          <MapPinIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">Belum ada titik konsumsi</p>
          <p className="text-xs text-gray-400 mt-1">Klik \"Buat Titik\" untuk mulai.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {points.map((p) => (
            <Card key={p.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-semibold text-gray-900 break-words">#{p.code} · {p.name}</h3>
                  {p.description && <p className="text-xs text-gray-500 mt-1 whitespace-pre-wrap break-words">{p.description}</p>}
                </div>
                <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full font-bold ${p.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'}`}>
                  {p.is_active ? 'BISA DILAKUKAN' : 'DITUTUP'}
                </span>
              </div>

              <div className="mt-3 flex items-center gap-2 text-xs text-gray-500">
                <QrCodeIcon className="w-4 h-4 text-gray-400" />
                <span>Kode: <code className="text-gray-700 font-mono">{p.code}</code></span>
                <span className="text-gray-300">|</span>
                <span>Diambil {p.taken_count ?? 0} kali</span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => openDetail(p.id)}><QrCodeIcon className="w-4 h-4 mr-1" />Barcode</Button>
                <Button size="sm" variant="secondary" onClick={() => handleToggle(p)}>{p.is_active ? 'Tutup' : 'Buka'}</Button>
                <Button size="sm" variant="secondary" onClick={() => handleRegenerateCode(p)}><DownloadIcon className="w-4 h-4 mr-1" />Ubah Kode</Button>
                <Button size="sm" variant="secondary" onClick={() => navigate(`/absensi/consumption/point/${p.id}`)}><ClipboardListIcon className="w-4 h-4 mr-1" />Detail</Button>
                <Button size="sm" variant="danger" onClick={() => handleDelete(p)}><TrashIcon className="w-4 h-4" /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal buat titik */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Buat Titik Konsumsi" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nama titik konsumsi *</label>
            <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="cth. Dapur Utama, Kantin Selatan" maxLength={150} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Deskripsi (opsional)</label>
            <Textarea rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Lokasi / catatan titik" maxLength={500} />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={draft.is_active} onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })} />
            Aktifkan titik sekarang
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>Batal</Button>
            <Button type="submit" loading={saving}>Simpan Titik</Button>
          </div>
        </form>
      </Modal>

      {/* Modal barcode + log */}
      <Modal isOpen={!!detail} onClose={() => setDetail(null)} title={detail?.point ? `Barcode: ${detail.point.name}` : 'Detail Titik'} size="xl">
        {detailLoading || !detail?.point ? (
          <div className="flex justify-center py-10"><Loading /></div>
        ) : (
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-[#002B5C] text-white rounded-lg p-3 text-center">
                <QrCodeIcon className="w-8 h-8" />
                <p className="text-xs text-gray-300 mt-1">Kode: <code className="text-white font-mono font-bold">{detail.point.code}</code></p>
              </div>
              <div className="flex-1">
                <h4 className="font-bold text-gray-900">{detail.point.name}</h4>
                {detail.point.description && <p className="text-sm text-gray-600">{detail.point.description}</p>}
                <p className="text-xs text-gray-400">Diambil {detail.point.taken_count ?? 0} kali · {formatWib(detail.point.updated_at, 'full')}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-3">
              <div className="bg-white border border-gray-200 rounded-lg p-3 text-center">
                <p className="text-xs text-gray-500">Dibuat</p>
                <p className="text-sm font-semibold text-gray-800">{formatWib(detail.point.created_at, 'full')}</p>
              </div>
              <div className="bg-white border border-gray-200 rounded-lg p-3 text-center">
                <p className="text-xs text-gray-500">Diambil</p>
                <p className="text-sm font-semibold text-gray-800">{detail.point.taken_count ?? 0} kali</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-3">
              <Button size="sm" variant="secondary" onClick={() => { const url = `${window.location.origin}/absensi/consumption/point/${detail.point.id}/qr`; navigator.clipboard?.writeText(url).then(() => toast.success('Link QR disalin'), () => toast.error('Gagal menyalin')); }}><CopyIcon className="w-4 h-4 mr-1" />Tombol QR</Button>
              <Button size="sm" variant="secondary" onClick={() => handleRegenerateCode(detail.point)}><DownloadIcon className="w-4 h-4 mr-1" />Cetak Ulang</Button>
              <Button size="sm" variant="secondary" onClick={() => handleToggle(detail.point)}>{detail.point.is_active ? 'Tutup' : 'Buka'}</Button>
            </div>

            {/* Izin khusus scan: user boleh scan meski TIDAK hadir (pengecualian admin).
                Tanpa izin ini, scan konsumsi KETAT hanya untuk status 'hadir'. */}
            <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-sm font-semibold text-amber-900">Izin khusus scan ({allowances.length})</p>
              <p className="text-xs text-amber-700 mb-2">User di bawah bisa SCAN barcode ini meski tidak hadir / belum isi form. Selain mereka, hanya yang Hadir yang lolos.</p>
              <div className="flex gap-2 mb-2">
                <Input
                  placeholder="Cari nama anggota..."
                  value={allowQ}
                  onChange={(e) => setAllowQ(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); searchAllowUser(); } }}
                  className="flex-1"
                />
                <Button size="sm" variant="secondary" onClick={searchAllowUser}>Cari</Button>
              </div>
              {!!allowResults.length && !allowUser && (
                <div className="mb-2 max-h-32 overflow-auto border border-amber-200 rounded-lg bg-white divide-y">
                  {allowResults.map((m) => (
                    <button key={m.id} onClick={() => { setAllowUser(m); setAllowResults([]); }} className="w-full text-left px-3 py-2 text-sm hover:bg-amber-50">
                      <span className="font-medium text-gray-900">{m.full_name}</span>
                      <span className="text-xs text-gray-500"> @{m.username}</span>
                    </button>
                  ))}
                </div>
              )}
              {allowUser && (
                <div className="mb-2 flex items-center gap-2 p-2 bg-white border border-amber-200 rounded-lg">
                  <span className="text-sm font-medium text-gray-900 flex-1">{allowUser.full_name} <span className="text-xs text-gray-500">@{allowUser.username}</span></span>
                  <button onClick={() => setAllowUser(null)} className="text-xs text-gray-500 hover:text-red-600">Batal</button>
                </div>
              )}
              <div className="flex gap-2">
                <Input placeholder="Alasan izin (opsional)" value={allowNote} onChange={(e) => setAllowNote(e.target.value)} className="flex-1" />
                <Button size="sm" onClick={grantAllowance} disabled={!allowUser}><PlusIcon className="w-4 h-4 mr-1" />Beri izin</Button>
              </div>
              {!!allowances.length && (
                <div className="mt-2 space-y-1">
                  {allowances.map((a) => (
                    <div key={a.id} className="flex items-center gap-2 text-sm bg-white border border-amber-100 rounded-lg px-3 py-1.5">
                      <span className="font-medium text-gray-900 flex-1 truncate">{a.full_name} <span className="text-xs text-gray-500">@{a.username}</span></span>
                      <button onClick={() => revokeAllowance(a.id)} className="text-xs text-red-600 hover:underline">Cabut</button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {logs.length === 0 ? (
              <p className="text-center text-gray-500 text-sm py-6">Belum ada pengambilan. Anggota bisa memindai barcode ini.</p>
            ) : (
              <div className="overflow-auto max-h-[55vh]">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Nama</th>
                      <th className="px-3 py-2 text-left font-medium">Kode</th>
                      <th className="px-3 py-2 text-left font-medium">Dibuat</th>
                      <th className="px-3 py-2 text-left font-medium">Dipindai</th>
                      <th className="px-3 py-2 text-left font-medium">Status</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-3 py-2 font-medium text-gray-900">{l.full_name}</td>
                        <td className="px-3 py-2 text-gray-600 font-mono text-xs">{l.point_code}</td>
                        <td className="px-3 py-2 text-gray-500 text-xs">{formatWib(l.created_at, 'full')}</td>
                        <td className="px-3 py-2 text-gray-500 text-xs">{formatWib(l.scanned_at, 'full')}</td>
                        <td className="px-3 py-2">
                          <span className={`text-xs font-semibold ${l.attendance_status === 'hadir' ? 'text-green-700' : 'text-red-600'}`}>{l.attendance_status === 'hadir' ? 'Hadir' : 'Tidak Hadir'}</span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button size="sm" variant="secondary" onClick={() => handleManualTake(detail.point, l.user_id, l.full_name)} title="Tandai tangan manual"><UsersIcon className="w-3.5 h-3.5" /></Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
