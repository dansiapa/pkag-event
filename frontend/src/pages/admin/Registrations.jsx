import { useState, useEffect } from 'react';
import { DownloadIcon, SearchIcon, UsersIcon, TicketIcon, CheckCircleIcon, RefreshIcon, MailIcon } from '../../components/icons';
import { Card, Button, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

// Normalisasi daftar tiket sebuah pendaftaran (data lama tanpa event_tickets
// ditampilkan sebagai satu tiket dari kode utama pendaftaran).
const getTickets = (r) => r.tickets?.length
  ? r.tickets
  : [{ ticket_code: r.ticket_code, ticket_no: 1, check_in_status: r.check_in_status }];

// Label status pengiriman email tiket (registrations.email_status).
// NULL = pendaftaran lama, sebelum status email dicatat.
const EMAIL_STATUS = {
  sent: { label: 'Terkirim', cls: 'bg-green-100 text-green-700' },
  failed: { label: 'Gagal', cls: 'bg-red-100 text-red-700' },
  skipped: { label: 'Tidak dikirim', cls: 'bg-amber-100 text-amber-700' },
};

// created_at / email_*_at disimpan UTC 'YYYY-MM-DD HH:MM:SS' -> tampilkan WIB
const formatWib = (v) => {
  if (!v) return '';
  const d = new Date(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const fmtWib = (iso) => iso ? new Date(iso).toLocaleString('id-ID', {
  timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
}) + ' WIB' : '';

/** Status efektif pendaftaran (tombol admin + periode registrasi). */
function registrationStatus(c, now = Date.now()) {
  if (!c.registration_open) return { open: false, label: 'Ditutup' };
  if (c.registration_start && now < Date.parse(c.registration_start)) return { open: false, label: `Dibuka ${fmtWib(c.registration_start)}` };
  if (c.registration_end && now > Date.parse(c.registration_end)) return { open: false, label: `Ditutup sejak ${fmtWib(c.registration_end)}` };
  return { open: true, label: c.registration_end ? `Dibuka s/d ${fmtWib(c.registration_end)}` : 'Dibuka' };
}

function checkinStatus(c, now = Date.now()) {
  if (!c.checkin_open) return { open: false, label: 'Ditutup' };
  if (c.checkin_until && now > Date.parse(c.checkin_until)) return { open: false, label: `Ditutup sejak ${fmtWib(c.checkin_until)}` };
  return { open: true, label: c.checkin_until ? `Dibuka s/d ${fmtWib(c.checkin_until)}` : 'Dibuka' };
}

/** Satu baris kontrol buka/tutup (Pendaftaran / Check-in). */
function OpenCloseControl({ title, status, busy, onClose, onOpen }) {
  const [until, setUntil] = useState('');
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-sm font-medium">{title}</p>
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${status.open ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
          {status.label}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="datetime-local"
          value={until}
          onChange={e => setUntil(e.target.value)}
          className="px-2 py-1 border rounded text-xs"
          title="Opsional: otomatis tertutup lagi pada waktu ini. Kosong = buka tanpa batas."
        />
        <Button size="xs" variant="success" loading={busy === 'open'}
          onClick={() => onOpen(until ? new Date(until).toISOString() : null).then(ok => ok && setUntil(''))}>
          {status.open ? 'Perbarui' : 'Buka'}{until ? ' s/d waktu ini' : ''}
        </Button>
        {status.open && (
          <Button size="xs" variant="danger" loading={busy === 'close'} onClick={onClose}>Tutup Sekarang</Button>
        )}
      </div>
      <p className="mt-1 text-[11px] text-gray-400">Isi waktu bila ingin otomatis tertutup lagi; kosongkan untuk buka tanpa batas.</p>
    </div>
  );
}

export default function AdminRegistrations() {
  const [events, setEvents] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [processing, setProcessing] = useState(null); // ticket_code yang sedang diproses
  const [resending, setResending] = useState(null); // id pendaftaran yang sedang dikirim ulang emailnya
  // Kuota per kategori + status buka/tutup pendaftaran & check-in event terpilih.
  const [capacity, setCapacity] = useState(null);
  const [controlBusy, setControlBusy] = useState(null); // 'registration:open' | 'checkin:close' | 'over' ...

  const loadCapacity = (id = selectedEvent) => {
    if (!id) { setCapacity(null); return; }
    api.get(`/events/${id}/capacity`).then(res => setCapacity(res.data.data)).catch(() => setCapacity(null));
  };

  // Ubah pengaturan event (buka/tutup pendaftaran & check-in, melebihi kapasitas).
  const updateControls = async (payload, busyKey, confirmMsg) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return false;
    setControlBusy(busyKey);
    try {
      const res = await api.post(`/events/${selectedEvent}/controls`, payload);
      toast.success(res.data?.message || 'Tersimpan');
      loadCapacity();
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan pengaturan');
      return false;
    } finally { setControlBusy(null); }
  };

  useEffect(() => {
    api.get('/events/admin/all').then(res => setEvents(res.data.data || []))
      .catch(() => toast.error('Gagal memuat events')).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (selectedEvent) {
      setLoading(true);
      api.get(`/registrations/admin/all?event_id=${selectedEvent}`)
        .then(res => setRegistrations(res.data.data || []))
        .finally(() => setLoading(false));
    } else setRegistrations([]);
    loadCapacity(selectedEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEvent]);

  // Muat ulang daftar pendaftaran (dipakai setelah aksi absen manual)
  const refreshRegistrations = () => {
    if (!selectedEvent) return;
    api.get(`/registrations/admin/all?event_id=${selectedEvent}`)
      .then(res => setRegistrations(res.data.data || []))
      .catch(() => {});
    loadCapacity();
  };

  // Hadir Semua / Reset Semua untuk satu pendaftar (semua tiketnya).
  const handleBulk = async (r, action) => {
    const n = getTickets(r).length;
    const msg = action === 'all'
      ? `Tandai SEMUA ${n} tiket milik ${r.full_name} sebagai hadir?`
      : `Reset status hadir SEMUA ${n} tiket milik ${r.full_name}?`;
    if (!window.confirm(msg)) return;
    const key = `${action}:${r.ticket_code}`;
    setProcessing(key);
    try {
      const res = await api.post(`/checkin/${action === 'all' ? 'all' : 'undo-all'}/${selectedEvent}/${r.ticket_code}`);
      toast.success(res.data?.message || 'Berhasil');
      refreshRegistrations();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memproses');
    } finally { setProcessing(null); }
  };

  // Tandai HADIR satu tiket secara manual (fallback scanner usher).
  // Memakai endpoint check-in resmi agar log & aturan (event, status) tetap konsisten.
  const handleManualCheckin = async (code) => {
    const c = (code || '').trim().toUpperCase();
    if (!c) { toast.error('Kode tiket wajib diisi'); return; }
    if (!selectedEvent) { toast.error('Pilih event dulu'); return; }
    setProcessing(c);
    try {
      const res = await api.post(`/checkin/${selectedEvent}/${c}`);
      toast.success(res.data?.message || 'Berhasil ditandai hadir');
      refreshRegistrations();
    } catch (err) {
      const d = err.response?.data;
      toast.error(d?.message || 'Gagal menandai hadir');
    } finally { setProcessing(null); }
  };

  // Batalkan status hadir (reset) satu tiket.
  const handleManualUndo = async (code) => {
    const c = (code || '').trim().toUpperCase();
    if (!c || !selectedEvent) return;
    setProcessing(c);
    try {
      const res = await api.post(`/checkin/undo/${selectedEvent}/${c}`);
      toast.success(res.data?.message || 'Status hadir dibatalkan');
      refreshRegistrations();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal membatalkan');
    } finally { setProcessing(null); }
  };

  // Kirim ulang email e-tiket ke pendaftar
  const handleResendEmail = async (r) => {
    if (!window.confirm(`Kirim ulang email tiket ke ${r.email}?`)) return;
    setResending(r.id);
    try {
      const res = await api.post(`/registrations/admin/${r.id}/resend-email`);
      toast.success(res.data?.message || 'Email terkirim');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengirim ulang email');
    } finally {
      // Status (Terkirim / Gagal + alasan) selalu dimuat ulang dari server
      refreshRegistrations();
      setResending(null);
    }
  };

  const handleExport = () => {
    if (!selectedEvent) return;
    const token = localStorage.getItem('token');
    window.open(`${api.defaults.baseURL}/registrations/admin/export/${selectedEvent}?token=${token}`, '_blank');
  };

  const filtered = registrations.filter(r => 
    r.full_name.toLowerCase().includes(search.toLowerCase()) ||
    r.phone?.includes(search) || r.ticket_code.includes(search.toUpperCase()) ||
    (r.tickets || []).some(t => t.ticket_code.includes(search.toUpperCase()))
  );
  const totalTickets = registrations.reduce((s, r) => s + (r.tickets?.length || r.ticket_count || 1), 0);
  const checkedIn = registrations.reduce((s, r) => 
    s + (r.tickets?.length 
      ? r.tickets.filter(t => t.check_in_status === 'checked_in').length 
      : (r.check_in_status === 'checked_in' ? (r.ticket_count || 1) : 0)), 0);
  const stats = { total: registrations.length, tickets: totalTickets, checkedIn };

  if (loading && !events.length) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Data Pendaftaran</h1>
        {selectedEvent && <Button onClick={handleExport}><DownloadIcon className="w-4 h-4 mr-2" />Export CSV</Button>}
      </div>
      <Card className="p-4 mb-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Pilih Event</label>
            <select value={selectedEvent} onChange={e => setSelectedEvent(e.target.value)} className="w-full px-3 py-2 border rounded-lg">
              <option value="">-- Pilih Event --</option>
              {events.map(e => <option key={e.id} value={e.id}>{e.name_en}</option>)}
            </select>
            {selectedEvent && capacity && (
              <label className="mt-3 flex items-start gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={capacity.allow_over_capacity}
                  disabled={controlBusy === 'over'}
                  onChange={e => updateControls(
                    { allow_over_capacity: e.target.checked }, 'over',
                    e.target.checked ? 'Izinkan pendaftaran tetap masuk walau kuota sudah penuh?' : null,
                  )}
                />
                <span>
                  Izinkan melebihi kapasitas
                  <span className="block text-xs text-gray-500">
                    {capacity.allow_over_capacity
                      ? 'Aktif — pendaftaran tetap diterima walau kuota penuh.'
                      : 'Nonaktif — pendaftaran otomatis ditolak saat kuota penuh.'}
                  </span>
                </span>
              </label>
            )}
          </div>
          {selectedEvent && capacity && (<>
            <OpenCloseControl
              title="Pendaftaran"
              status={registrationStatus(capacity)}
              busy={controlBusy?.startsWith('registration:') ? controlBusy.split(':')[1] : null}
              onOpen={(until) => updateControls({ registration: 'open', registration_until: until }, 'registration:open')}
              onClose={() => updateControls({ registration: 'close' }, 'registration:close', 'Tutup pendaftaran sekarang? Peserta baru tidak bisa mendaftar.')}
            />
            <OpenCloseControl
              title="Check-in"
              status={checkinStatus(capacity)}
              busy={controlBusy?.startsWith('checkin:') ? controlBusy.split(':')[1] : null}
              onOpen={(until) => updateControls({ checkin: 'open', checkin_until: until }, 'checkin:open')}
              onClose={() => updateControls({ checkin: 'close' }, 'checkin:close', 'Tutup check-in sekarang? Usher tidak bisa scan/hadirkan peserta.')}
            />
          </>)}
        </div>
      </Card>
      {selectedEvent && (<>
        <div className="grid grid-cols-3 gap-4 mb-6">
          {[
            {icon: UsersIcon, val: stats.total, label: 'Pendaftar', bgClass: 'bg-blue-100', textClass: 'text-blue-600'}, 
            {icon: TicketIcon, val: stats.tickets, label: 'Total Tiket', bgClass: 'bg-green-100', textClass: 'text-green-600',
              // Natal: rincian per kuota (Anak = anak + pendamping anak)
              detail: capacity?.natal ? [
                ['Total tiket Natal Umum', capacity.main.registered, capacity.main.capacity],
                ['Total tiket Natal Anak', capacity.anak.registered, capacity.anak.capacity],
              ] : capacity ? [['Terdaftar', capacity.main.registered, capacity.main.capacity]] : null},
            {icon: CheckCircleIcon, val: stats.checkedIn, label: 'Check-in', bgClass: 'bg-purple-100', textClass: 'text-purple-600',
              detail: capacity?.natal ? [
                ['Check-in Natal Umum', capacity.main.checked_in, capacity.main.capacity],
                ['Check-in Natal Anak', capacity.anak.checked_in, capacity.anak.capacity],
              ] : null}
          ].map((s,i) => (
            <Card key={i} className="p-4"><div className="flex items-center gap-3 flex-wrap">
              <div className={`w-10 h-10 rounded-lg ${s.bgClass} flex items-center justify-center`}><s.icon className={`w-5 h-5 ${s.textClass}`} /></div>
              <div><p className="text-2xl font-bold">{s.val}</p><p className="text-sm text-gray-500">{s.label}</p></div>
              {s.detail && (
                <div className="ml-auto text-xs text-gray-600 space-y-0.5">
                  {s.detail.map(([label, val, cap]) => (
                    <p key={label} className="flex justify-between gap-3">
                      <span>{label}:</span>
                      <span className={`font-semibold tabular-nums ${val > cap ? 'text-red-600' : ''}`}>{val}/{cap}</span>
                    </p>
                  ))}
                </div>
              )}
            </div></Card>
          ))}
        </div>
        <div className="relative mb-4">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input type="text" placeholder="Cari..." value={search} onChange={e => setSearch(e.target.value)} className="w-full pl-10 pr-4 py-2 border rounded-lg" />
        </div>

        {loading ? <Loading /> : !filtered.length ? <Card className="p-8 text-center text-gray-500">Belum ada data</Card> : (
          <Card className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-gray-50 border-b"><tr>
              {['Kode','Nama','No HP','Email','Tiket','Status','Aksi'].map(h => <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y">{filtered.map(r => {
              const tickets = r.tickets?.length ? r.tickets : [{ ticket_code: r.ticket_code, ticket_no: 1, check_in_status: r.check_in_status }];
              return (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <p className="font-mono text-xs">{r.ticket_code}</p>
                  {tickets.length > 1 && (
                    <div className="mt-1 space-y-0.5">
                      {tickets.map(t => (
                        <p key={t.ticket_no} className="font-mono text-[11px] text-gray-500">
                          #{t.ticket_no} {t.ticket_code}
                          {t.check_in_status === 'checked_in' && <span className="text-green-600 ml-1">✓</span>}
                        </p>
                      ))}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 font-medium">
                  {r.full_name}
                  {r.attendee_type === 'karyawan' && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-700 whitespace-nowrap">Karyawan</span>
                  )}
                  {r.attendee_type === 'pekerja_gedung' && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-700 whitespace-nowrap">Pekerja Gedung</span>
                  )}
                </td>
                <td className="px-4 py-3">{r.phone}</td>
                <td className="px-4 py-3">
                  <p className="break-all">{r.email}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const st = EMAIL_STATUS[r.email_status];
                      const when = r.email_status === 'sent' ? r.email_sent_at : r.email_last_attempt_at;
                      const title = [
                        r.email_error && `Alasan: ${r.email_error}`,
                        when && `Terakhir: ${formatWib(when)} WIB`,
                        r.email_attempts > 1 && `Percobaan: ${r.email_attempts}x`,
                      ].filter(Boolean).join('\n') || 'Status email belum tercatat (pendaftaran lama)';
                      return (
                        <span title={title}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap cursor-help ${st ? st.cls : 'bg-gray-100 text-gray-500'}`}>
                          {st ? st.label : 'Belum tercatat'}
                          {r.email_attempts > 1 ? ` · ${r.email_attempts}x` : ''}
                        </span>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => handleResendEmail(r)}
                      disabled={resending === r.id || r.status === 'cancelled'}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium text-[#002B5C] border-[#002B5C]/30 hover:bg-[#002B5C]/5 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                      title="Kirim ulang email e-tiket"
                    >
                      <MailIcon className="w-3 h-3" />
                      {resending === r.id ? 'Mengirim...' : 'Kirim Ulang'}
                    </button>
                  </div>
                  {r.email_status === 'failed' && r.email_error && (
                    <p className="mt-1 text-[10px] text-red-600 max-w-[220px] truncate" title={r.email_error}>{r.email_error}</p>
                  )}
                </td>
                <td className="px-4 py-3 text-center">{r.ticket_count || 1}</td>
                <td className="px-4 py-3">
                  {(() => {
                    const done = tickets.filter(t => t.check_in_status === 'checked_in').length;
                    if (tickets.length === 1) {
                      return done === 1
                        ? <span className="px-2 py-1 rounded-full text-xs bg-green-100 text-green-700">Hadir</span>
                        : <span className="px-2 py-1 rounded-full text-xs bg-gray-100">Pending</span>;
                    }
                    const cls = done === tickets.length ? 'bg-green-100 text-green-700'
                      : done > 0 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600';
                    return (
                      <span className={`px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap ${cls}`}>
                        {done}/{tickets.length} hadir
                      </span>
                    );
                  })()}
                </td>
                <td className="px-4 py-3">
                  {tickets.length === 1 ? (
                    (() => {
                      const t = tickets[0];
                      const hadir = t.check_in_status === 'checked_in';
                      const busy = processing === t.ticket_code;
                      return (
                        <div className="flex gap-1">
                          <Button
                            size="xs"
                            variant={hadir ? 'secondary' : 'success'}
                            disabled={hadir}
                            loading={busy}
                            onClick={() => handleManualCheckin(t.ticket_code)}
                            title={hadir ? 'Sudah hadir' : 'Tandai hadir'}
                          >
                            {!hadir && <CheckCircleIcon className="w-3 h-3 mr-1" />}Hadir
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={!hadir}
                            loading={busy}
                            onClick={() => handleManualUndo(t.ticket_code)}
                            title="Reset status hadir"
                          >
                            <RefreshIcon className="w-3 h-3 mr-1" />Reset
                          </Button>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="flex items-start gap-3">
                    <div className="flex flex-col gap-1">
                      {tickets.map(t => {
                        const hadir = t.check_in_status === 'checked_in';
                        const busy = processing === t.ticket_code;
                        return (
                          <div key={t.ticket_no} className="flex items-center gap-1">
                            <span className="text-[11px] text-gray-500 font-mono w-6">#{t.ticket_no}</span>
                            <Button
                              size="xs"
                              variant={hadir ? 'secondary' : 'success'}
                              disabled={hadir}
                              loading={busy}
                              onClick={() => handleManualCheckin(t.ticket_code)}
                              title={hadir ? `Tiket #${t.ticket_no} sudah hadir` : `Tandai tiket #${t.ticket_no} hadir`}
                            >
                              {!hadir && <CheckCircleIcon className="w-3 h-3 mr-1" />}Hadir
                            </Button>
                            <Button
                              size="xs"
                              variant="secondary"
                              disabled={!hadir}
                              loading={busy}
                              onClick={() => handleManualUndo(t.ticket_code)}
                              title={`Reset tiket #${t.ticket_no}`}
                            >
                              <RefreshIcon className="w-3 h-3" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                    {(() => {
                      const done = tickets.filter(t => t.check_in_status === 'checked_in').length;
                      return (
                        <div className="flex flex-col gap-1">
                          <Button
                            size="xs"
                            variant="success"
                            disabled={done === tickets.length}
                            loading={processing === `all:${r.ticket_code}`}
                            onClick={() => handleBulk(r, 'all')}
                            title="Tandai semua tiket pendaftar ini hadir"
                          >
                            <CheckCircleIcon className="w-3 h-3 mr-1" />Hadir Semua
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={done === 0}
                            loading={processing === `undo:${r.ticket_code}`}
                            onClick={() => handleBulk(r, 'undo')}
                            title="Reset status hadir semua tiket pendaftar ini"
                          >
                            <RefreshIcon className="w-3 h-3 mr-1" />Reset Semua
                          </Button>
                        </div>
                      );
                    })()}
                    </div>
                  )}
                </td>
              </tr>
              );
            })}</tbody>
          </table></Card>
        )}
      </>)}
    </div>
  );
}
