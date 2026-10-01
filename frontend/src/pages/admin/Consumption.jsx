import { useState, useEffect, useCallback } from 'react';
import {
  PlusIcon, TrashIcon, RefreshIcon, DownloadIcon, SearchIcon,
  UtensilsIcon, CheckCircleIcon, XCircleIcon, UsersIcon, PowerIcon,
} from '../../components/icons';
import { Button, Card, Input, Modal, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

const EMPTY_SESSION = { name: '', description: '' };

const fmtTime = (v) => {
  if (!v) return '-';
  try {
    return new Date(v).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
  } catch { return String(v); }
};

/** Baris sesi konsumsi (module scope agar tampilan stabil). */
function SessionRow({ s, active, onSelect, onToggle, onDelete }) {
  const { summary } = s;
  const pct = summary.registered ? Math.round((summary.consumed / summary.registered) * 100) : 0;
  return (
    <div
      onClick={() => onSelect(s)}
      className={`p-4 rounded-xl border cursor-pointer transition-colors ${
        active ? 'border-[#002B5C] bg-blue-50' : 'border-gray-200 hover:border-gray-300 bg-white'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-gray-900 flex items-center gap-2">
            <UtensilsIcon className="w-4 h-4 text-[#002B5C] flex-shrink-0" />
            <span className="truncate">{s.name}</span>
            {s.status === 'closed' ? (
              <span className="px-2 py-0.5 text-[10px] bg-gray-200 text-gray-600 rounded-full">Tutup</span>
            ) : (
              <span className="px-2 py-0.5 text-[10px] bg-green-100 text-green-700 rounded-full">Buka</span>
            )}
          </p>
          {s.description && <p className="text-xs text-gray-500 mt-0.5 truncate">{s.description}</p>}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => onToggle(s)} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" title={s.status === 'open' ? 'Tutup sesi' : 'Buka sesi'}>
            <PowerIcon className="w-4 h-4" />
          </button>
          <button onClick={() => onDelete(s)} className="p-2 rounded-lg text-gray-500 hover:bg-red-50" title="Hapus sesi">
            <TrashIcon className="w-4 h-4 text-red-500" />
          </button>
        </div>
      </div>
      <div className="mt-3">
        <div className="flex justify-between text-xs text-gray-600 mb-1">
          <span>{summary.consumed} / {summary.registered} diambil</span>
          <span className="text-gray-400">{pct}%</span>
        </div>
        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
          <div className="h-full bg-[#002B5C] transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

/** Daftar barcode terdaftar di sesi. */
function EntriesTable({ entries, loading, selected, toggle, bulk, search, onRemove }) {
  const filtered = entries.filter(e =>
    !search ||
    (e.attendee_name || '').toLowerCase().includes(search.toLowerCase()) ||
    e.ticket_code.includes(search.toUpperCase())
  );

  if (loading) return <div className="flex justify-center py-10"><Loading /></div>;
  if (!entries.length) {
    return (
      <div className="text-center py-10 text-gray-500">
        <UtensilsIcon className="w-10 h-10 mx-auto mb-3 opacity-40" />
        <p className="text-sm">Belum ada barcode terdaftar di sesi ini.</p>
        <p className="text-xs mt-1">Centang barcode di bawah lalu klik &quot;Daftarkan ke Konsumsi&quot;.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 border-b">
          <tr>
            <th className="px-3 py-3 w-10">
              <input
                type="checkbox"
                checked={entries.length > 0 && selected.size === entries.length}
                onChange={(e) => bulk(e.target.checked, entries)}
                title="Pilih semua"
              />
            </th>
            {['Kode Tiket', 'Nama', 'Status', 'Waktu', ''].map((h, i) => (
              <th key={i} className="px-3 py-3 text-left font-medium text-gray-600">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {filtered.map(e => {
            const done = e.status === 'consumed';
            return (
              <tr key={e.id} className={`hover:bg-gray-50 ${done ? 'opacity-70' : ''}`}>
                <td className="px-3 py-3">
                  <input
                    type="checkbox"
                    checked={selected.has(e.ticket_code)}
                    disabled={done}
                    onChange={() => toggle(e.ticket_code)}
                    title={done ? 'Sudah diambil konsumsi' : 'Pilih untuk didaftarkan'}
                  />
                </td>
                <td className="px-3 py-3 font-mono text-xs">{e.ticket_code}</td>
                <td className="px-3 py-3">{e.attendee_name || '-'}</td>
                <td className="px-3 py-3">
                  {done ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">
                      <CheckCircleIcon className="w-3.5 h-3.5" />Diambil
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600">
                      <XCircleIcon className="w-3.5 h-3.5" />Belum
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-xs text-gray-500">
                  {done ? fmtTime(e.consumed_at) : '-'}
                  {done && e.consumed_by_name && (
                    <span className="block text-[11px] text-gray-400">oleh {e.consumed_by_name}</span>
                  )}
                </td>
                <td className="px-3 py-3 text-right">
                  <button
                    onClick={() => onRemove(e)}
                    className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500"
                    title="Keluarkan dari daftar"
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!filtered.length && (
        <p className="text-center text-sm text-gray-400 py-6">Tidak ada yang cocok dengan pencarian.</p>
      )}
    </div>
  );
}


/** Panel kandidat: barcode yang SUDAH scan kehadiran & belum terdaftar. */
function CandidatePicker({ candidates, loading, selected, toggle, bulk }) {
  const [code, setCode] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!c) return;
    if (!selected.has(c)) toggle(c);
    setCode('');
  };

  if (loading) return <div className="flex justify-center py-8"><Loading /></div>;

  return (
    <div>
      <form onSubmit={submit} className="flex gap-2 mb-3">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Tempel / ketik kode barcode, lalu Enter"
          className="flex-1 px-3 py-2 border rounded-lg text-sm"
        />
        <Button type="submit" size="sm">Tambah</Button>
      </form>

      {!candidates.length ? (
        <p className="text-sm text-gray-500 text-center py-6">
          Semua barcode yang sudah scan kehadiran sudah terdaftar di sesi ini.
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => bulk(selected.size !== candidates.length, candidates)}
              className="text-xs text-blue-600 hover:underline">
              {selected.size === candidates.length ? 'Batalkan semua' : 'Pilih semua'}
            </button>
            <span className="text-xs text-gray-400">{candidates.length} barcode tersedia</span>
          </div>
          <div className="max-h-64 overflow-y-auto border rounded-lg divide-y divide-gray-100">
            {candidates.map(c => (
              <label key={c.ticket_code} className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.has(c.ticket_code)}
                  onChange={() => toggle(c.ticket_code)}
                />
                <span className="font-mono text-xs text-gray-700">{c.ticket_code}</span>
                <span className="text-sm text-gray-600 truncate">{c.full_name}</span>
                <span className="ml-auto text-[11px] text-gray-400 flex-shrink-0">
                  Tiket {c.ticket_no}{c.ticket_count > 1 ? `/${c.ticket_count}` : ''}
                </span>
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}


export default function AdminConsumption() {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [sessions, setSessions] = useState([]);
  const [session, setSession] = useState(null);
  const [entries, setEntries] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [sForm, setSForm] = useState(EMPTY_SESSION);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.get('/events/admin/all')
      .then(r => setEvents(r.data.data || []))
      .catch(() => toast.error('Gagal memuat event'))
      .finally(() => setLoading(false));
  }, []);

  const fetchSessions = useCallback(async (silent) => {
    if (!eventId) return;
    if (!silent) setLoadingEntries(true);
    try {
      const res = await api.get(`/consumption/sessions?event_id=${eventId}`);
      const list = res.data.data || [];
      setSessions(list);
      setSession(prev => (prev && list.find(s => s.id === prev.id)) || list[0] || null);
    } catch {
      toast.error('Gagal memuat sesi konsumsi');
    } finally {
      setLoadingEntries(false);
    }
  }, [eventId]);

  // Kandidat = barcode yang sudah check-in DAN belum terdaftar di sesi ini.
  const fetchCandidates = useCallback(async () => {
    if (!eventId || !session) { setCandidates([]); return; }
    try {
      const [candRes, entRes] = await Promise.all([
        api.get(`/registrations/admin/all?event_id=${eventId}`),
        api.get(`/consumption/sessions/${session.id}/entries`),
      ]);
      const regs = candRes.data.data || [];
      const ent = entRes.data.data?.entries || [];
      const registered = new Set(ent.map(e => e.ticket_code));
      setEntries(ent);

      const flat = regs.flatMap(r =>
        r.tickets?.length
          ? r.tickets.map(t => ({ ...t, full_name: r.full_name, ticket_count: r.ticket_count || 1 }))
          : [{ ticket_code: r.ticket_code, ticket_no: 1, check_in_status: r.check_in_status, full_name: r.full_name, ticket_count: r.ticket_count || 1 }]
      );
      setCandidates(flat.filter(t => t.check_in_status === 'checked_in' && !registered.has(t.ticket_code)));
    } catch {
      toast.error('Gagal memuat daftar barcode');
    }
  }, [eventId, session]);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);
  useEffect(() => { setSelected(new Set()); fetchCandidates(); }, [fetchCandidates]);
  useEffect(() => { setSession(null); setEntries([]); setCandidates([]); setSelected(new Set()); }, [eventId]);

  const toggle = (code) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(code)) next.delete(code); else next.add(code);
    return next;
  });
  const bulk = (on, list) => setSelected(prev => {
    const next = new Set(prev);
    list.forEach(x => { if (on) next.add(x.ticket_code); else next.delete(x.ticket_code); });
    return next;
  });


  const handleRegister = async () => {
    if (!session || !selected.size) return;
    setSaving(true);
    try {
      const res = await api.post(`/consumption/sessions/${session.id}/register`, {
        codes: [...selected],
        only_checked_in: true,
      });
      const d = res.data.data || {};
      toast.success(res.data.message);
      if (d.skipped?.length) {
        const reasons = [...new Set(d.skipped.map(s => s.reason))].join(', ');
        toast.error(`Dilewati: ${reasons}`);
      }
      setSelected(new Set());
      await fetchSessions(true);
      await fetchCandidates();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mendaftarkan barcode');
    } finally { setSaving(false); }
  };

  const handleRemove = async (entry) => {
    if (!confirm(`Keluarkan ${entry.ticket_code} dari daftar konsumsi?`)) return;
    try {
      await api.delete(`/consumption/sessions/${session.id}/entries/${entry.id}`);
      toast.success('Barcode dikeluarkan');
      await fetchSessions(true);
      await fetchCandidates();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengeluarkan barcode');
    }
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    if (!sForm.name.trim()) return;
    setSaving(true);
    try {
      await api.post('/consumption/sessions', { event_id: eventId, ...sForm });
      toast.success('Sesi konsumsi dibuat');
      setModalOpen(false);
      setSForm(EMPTY_SESSION);
      await fetchSessions(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal membuat sesi');
    } finally { setSaving(false); }
  };

  const handleToggleSession = async (s) => {
    try {
      await api.patch(`/consumption/sessions/${s.id}`, { status: s.status === 'open' ? 'closed' : 'open' });
      await fetchSessions(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah status sesi');
    }
  };

  const handleDeleteSession = async (s) => {
    if (!confirm(`Hapus sesi "${s.name}" beserta daftar barcodenya?`)) return;
    try {
      await api.delete(`/consumption/sessions/${s.id}`);
      toast.success('Sesi dihapus');
      setSession(null);
      await fetchSessions(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus sesi');
    }
  };

  const exportCsv = () => {
    if (!session) return;
    const token = localStorage.getItem('token');
    window.open(`${api.defaults.baseURL}/consumption/sessions/${session.id}/export?token=${token}`, '_blank');
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;


  return (
    <div className="animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold inline-flex items-center gap-2">
            <UtensilsIcon className="w-6 h-6 text-[#002B5C]" />Konsumsi
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Daftarkan barcode yang sudah scan kehadiran, lalu biarkan usher scan lagi saat pengambilan.
          </p>
        </div>
        <div className="flex gap-2">
          {session && (
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <DownloadIcon className="w-4 h-4 mr-1" />Export CSV
            </Button>
          )}
          <Button size="sm" disabled={!eventId} onClick={() => setModalOpen(true)}>
            <PlusIcon className="w-4 h-4 mr-1" />Buat Sesi
          </Button>
        </div>
      </div>

      <Card className="p-4 mb-5">
        <label className="block text-sm font-medium mb-2">Pilih Event</label>
        <select value={eventId} onChange={e => setEventId(e.target.value)} className="w-full md:w-96 px-3 py-2 border rounded-lg">
          <option value="">-- Pilih Event --</option>
          {events.map(e => <option key={e.id} value={e.id}>{e.name_en}</option>)}
        </select>
      </Card>

      {eventId && !sessions.length && (
        <Card className="p-12 text-center text-gray-500">
          <UtensilsIcon className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>Belum ada sesi konsumsi untuk event ini.</p>
          <p className="text-sm mt-1">Klik <strong>Buat Sesi</strong>, mis. &quot;Makan Siang&quot;.</p>
        </Card>
      )}

      {sessions.length > 0 && (
        <div className="grid lg:grid-cols-3 gap-5">
          <div className="lg:col-span-1">
            <h2 className="text-sm font-semibold text-gray-700 mb-2">Sesi Konsumsi</h2>
            <div className="space-y-3">
              {sessions.map(s => (
                <SessionRow
                  key={s.id}
                  s={s}
                  active={session?.id === s.id}
                  onSelect={setSession}
                  onToggle={handleToggleSession}
                  onDelete={handleDeleteSession}
                />
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-5">
            {session && (
              <>
                <Card className="overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b">
                    <div>
                      <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                        <UsersIcon className="w-4 h-4 text-[#002B5C]" />
                        Daftar Barcode — {session.name}
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {session.summary?.consumed || 0} diambil dari {session.summary?.registered || 0} terdaftar
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {selected.size > 0 && (
                        <Button size="sm" onClick={handleRegister} loading={saving} disabled={session.status !== 'open'}>
                          <CheckCircleIcon className="w-4 h-4 mr-1" />
                          Daftarkan {selected.size} Barcode
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => fetchCandidates()}>
                        <RefreshIcon className="w-4 h-4 mr-1" />Muat Ulang
                      </Button>
                    </div>
                  </div>
                  <div className="p-3 border-b">
                    <div className="relative">
                      <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Cari nama atau kode tiket..."
                        className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm"
                      />
                    </div>
                  </div>
                  <EntriesTable
                    entries={entries}
                    loading={loadingEntries}
                    selected={selected}
                    toggle={toggle}
                    bulk={bulk}
                    search={search}
                    onRemove={handleRemove}
                  />
                </Card>


                <Card className="p-4">
                  <h3 className="font-semibold text-gray-900 mb-1">Tambah Barcode ke Sesi</h3>
                  <p className="text-xs text-gray-500 mb-3">
                    Hanya barcode yang sudah scan kehadiran.
                    {session.status !== 'open' && ' (sesi ditutup)'}
                  </p>
                  <CandidatePicker
                    candidates={candidates}
                    loading={loadingEntries}
                    selected={selected}
                    toggle={toggle}
                    bulk={bulk}
                  />
                  {selected.size > 0 && (
                    <div className="mt-3 pt-3 border-t flex justify-end">
                      <Button size="sm" onClick={handleRegister} loading={saving} disabled={session.status !== 'open'}>
                        Daftarkan {selected.size} Barcode ke &quot;{session.name}&quot;
                      </Button>
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Buat Sesi Konsumsi">
        <form onSubmit={handleCreateSession} className="space-y-4">
          <Input
            label="Nama Sesi *"
            value={sForm.name}
            onChange={e => setSForm({ ...sForm, name: e.target.value })}
            placeholder="Makan Siang"
            required
          />
          <Input
            label="Keterangan"
            value={sForm.description}
            onChange={e => setSForm({ ...sForm, description: e.target.value })}
            placeholder="Opsional"
          />
          <div className="flex justify-end gap-3 pt-2 border-t">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button type="submit" loading={saving}>{saving ? 'Menyimpan...' : 'Buat'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

