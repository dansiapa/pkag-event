import { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeftIcon, SearchIcon, AlertTriangleIcon, LogOutIcon, RefreshIcon, XIcon,
  UserIcon, CheckIcon, CameraIcon,
} from '../../components/icons';
import { toast } from '../../components/ui';
import { useAuthStore } from '../../hooks/useAuth';
import api from '../../utils/api';

/**
 * Scanner usher (alur mengikuti prototype "Scanner Usher PKAG"):
 *   1. Pilih mode (Check In / Konsumsi) + event (+ sesi konsumsi).
 *   2. Kamera layar penuh. Scan QR -> lembar hasil berisi SEMUA peserta di QR itu.
 *   3. Geser kartu ke kanan untuk check-in / ambil konsumsi per orang,
 *      atau geser tombol bawah untuk semua sekaligus.
 *   Input manual (tombol bulat kanan bawah): cari nama / email / kode tiket.
 */

const CATEGORY_STYLE = {
  dewasa: { label: 'Natal Dewasa', card: 'bg-blue-50 border-blue-600', avatar: 'bg-[#002B5C] text-white' },
  anak: { label: 'Natal Anak', card: 'bg-amber-50 border-amber-400', avatar: 'bg-amber-300 text-amber-900' },
  pendamping: { label: 'Pendamping Anak', card: 'bg-amber-100 border-amber-600', avatar: 'bg-amber-600 text-white' },
};
const DEFAULT_STYLE = { label: 'Tiket', card: 'bg-white border-[#002B5C]', avatar: 'bg-[#002B5C] text-white' };

const isDone = (t, mode) => (mode === 'checkin' ? t.check_in_status === 'checked_in' : t.consumption === 'consumed');
// Konsumsi hanya bisa diambil bila tiket sudah didaftarkan admin ke sesi ini.
const isActionable = (t, mode) => !isDone(t, mode) && (mode === 'checkin' || t.consumption === 'ready');

function cameraErrorMessage(err) {
  const msg = String(err?.message || err || '');
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return `Browser memblokir kamera karena halaman dibuka lewat HTTP (${window.location.origin}). Buka lewat HTTPS.`;
  }
  if (err?.name === 'NotAllowedError' || /permission/i.test(msg)) return 'Izin kamera ditolak. Buka pengaturan browser > Site Settings > Camera > Allow';
  if (err?.name === 'NotFoundError') return 'Kamera tidak ditemukan di perangkat ini.';
  if (err?.name === 'NotReadableError') return 'Kamera sedang digunakan aplikasi lain.';
  if (/ssl|secure/i.test(msg)) return 'Kamera memerlukan HTTPS.';
  return 'Gagal mengakses kamera.';
}

export default function Scanner() {
  const navigate = useNavigate();
  const { checkAuth, logout, user } = useAuthStore();
  const isUsher = user?.role === 'usher';

  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [mode, setMode] = useState('checkin'); // 'checkin' | 'consumption'
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState('');
  const [stats, setStats] = useState(null);
  const [view, setView] = useState('pick'); // 'pick' | 'scan'
  const [cameras, setCameras] = useState([]);
  const [camIdx, setCamIdx] = useState(0);
  const [cameraError, setCameraError] = useState(null);
  const [cameraRetry, setCameraRetry] = useState(0);
  const [current, setCurrent] = useState(null); // hasil lookup QR yang sedang dibuka
  const [manualOpen, setManualOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const busyRef = useRef(false);

  const currentEvent = events.find(e => String(e.id) === String(selectedEvent));
  const consumptionAllowed = !currentEvent
    || currentEvent.consumption_enabled == null
    || Number(currentEvent.consumption_enabled) === 1;
  const activeSession = sessions.find(s => String(s.id) === String(sessionId));
  const canScan = !!selectedEvent && (mode === 'checkin' || !!sessionId);
  // Kamera hanya diizinkan browser di "secure context": HTTPS, localhost,
  // atau origin yang didaftarkan lewat flag Chrome (unsafely-treat-insecure-origin-as-secure).
  const isHttps = window.isSecureContext;

  useEffect(() => { checkAuth(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api.get('/events').then(r => setEvents(r.data.data || [])).catch(console.error);
  }, []);

  useEffect(() => {
    if (!consumptionAllowed && mode === 'consumption') setMode('checkin');
  }, [consumptionAllowed, mode]);

  const fetchStats = useCallback(() => {
    if (!selectedEvent) { setStats(null); return; }
    api.get(`/checkin/stats/${selectedEvent}`)
      .then(res => setStats(res.data.data?.stats || null))
      .catch(() => {});
  }, [selectedEvent]);

  const fetchSessions = useCallback(() => {
    if (mode !== 'consumption' || !selectedEvent) { setSessions([]); return Promise.resolve([]); }
    return api.get(`/consumption/sessions?event_id=${selectedEvent}`)
      .then(res => {
        const open = (res.data.data || []).filter(s => s.status === 'open');
        setSessions(open);
        return open;
      })
      .catch(() => { setSessions([]); return []; });
  }, [mode, selectedEvent]);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  useEffect(() => {
    setSessionId('');
    fetchSessions().then(open => { if (open.length === 1) setSessionId(String(open[0].id)); });
  }, [fetchSessions]);

  // Mode/event/sesi tidak lengkap -> kembali ke layar pilih.
  useEffect(() => {
    if (view === 'scan' && !canScan) setView('pick');
  }, [view, canScan]);

  // ---------- KAMERA ----------
  // Daftar kamera diambil sekali; utamakan kamera belakang.
  const [camerasReady, setCamerasReady] = useState(false);
  useEffect(() => {
    if (view !== 'scan' || camerasReady) return;
    Html5Qrcode.getCameras()
      .then(list => {
        setCameras(list || []);
        const back = (list || []).findIndex(c => /back|rear|belakang|environment/i.test(c.label));
        setCamIdx(back >= 0 ? back : 0);
      })
      .catch(() => {})
      .finally(() => setCamerasReady(true));
  }, [view, camerasReady]);

  const cameraActive = view === 'scan' && camerasReady && !current && !manualOpen;
  const stopChainRef = useRef(Promise.resolve());
  const onDecodedRef = useRef(() => {});

  useEffect(() => {
    if (!cameraActive) return undefined;
    let cancelled = false;
    let qr = null;
    setCameraError(null);

    // Tunggu kamera sebelumnya benar-benar berhenti sebelum mulai lagi.
    const run = stopChainRef.current.then(async () => {
      if (cancelled) return;
      try {
        qr = new Html5Qrcode('qr-reader', { verbose: false });
        const src = cameras[camIdx]?.id || { facingMode: 'environment' };
        await qr.start(src, { fps: 10, qrbox: { width: 240, height: 240 } },
          (text) => onDecodedRef.current(text), () => {});
      } catch (err) {
        if (!cancelled) setCameraError(cameraErrorMessage(err));
      }
    });

    return () => {
      cancelled = true;
      stopChainRef.current = run.then(async () => {
        try {
          if (qr?.isScanning) await qr.stop();
          qr?.clear();
        } catch { /* kamera sudah berhenti */ }
      });
    };
  }, [cameraActive, camIdx, cameras, cameraRetry]);

  // ---------- BUKA QR ----------
  const openCode = async (raw) => {
    const code = String(raw || '').trim().toUpperCase();
    if (!code || busyRef.current) return;
    busyRef.current = true;
    try {
      const qs = mode === 'consumption' && sessionId ? `?session_id=${sessionId}` : '';
      const res = await api.get(`/checkin/lookup/${selectedEvent}/${encodeURIComponent(code)}${qs}`);
      setManualOpen(false);
      setCurrent(res.data.data);
      busyRef.current = false;
    } catch (err) {
      const d = err.response?.data;
      const msg = err.response?.status === 400 && /Invalid ticket format/.test(d?.message || '')
        ? `Bukan QR tiket PKAG: ${code}`
        : d?.message || 'Gagal membaca tiket';
      toast.error(msg);
      // Jeda singkat supaya QR yang sama tidak langsung terbaca berulang.
      setTimeout(() => { busyRef.current = false; }, 1500);
    }
  };
  onDecodedRef.current = openCode;

  const closeSheet = () => {
    setCurrent(null);
    fetchStats();
    if (mode === 'consumption') fetchSessions();
  };

  // Re-lookup saat mode diganti dari dalam lembar hasil (status konsumsi berbeda).
  const switchMode = (m) => {
    if (m === mode) return;
    setMode(m);
    if (current) setCurrent(null);
  };

  // ---------- AKSI PER TIKET ----------
  const commitTicket = async (t) => {
    try {
      if (mode === 'checkin') {
        await api.post(`/checkin/${selectedEvent}/${t.ticket_code}`);
      } else {
        await api.post(`/consumption/sessions/${sessionId}/scan`, { code: t.ticket_code });
      }
      toast.success(`${t.attendee_name || 'Tiket ' + t.ticket_no} ${mode === 'checkin' ? 'berhasil check in' : 'konsumsi diambil'}`);
      markTicket(t.ticket_code, true);
      return true;
    } catch (err) {
      const d = err.response?.data;
      if (d?.status === 'already_checked' || d?.status === 'already_consumed') {
        toast.warning(`${t.attendee_name || 'Tiket ' + t.ticket_no}: ${d.message}`);
        markTicket(t.ticket_code, true);
        return true;
      }
      toast.error(d?.message || 'Gagal menyimpan');
      return false;
    }
  };

  const markTicket = (code, done) => {
    setCurrent(c => c && ({
      ...c,
      tickets: c.tickets.map(t => {
        if (t.ticket_code !== code || !done) return t;
        return mode === 'checkin'
          ? { ...t, check_in_status: 'checked_in' }
          : { ...t, consumption: 'consumed' };
      }),
    }));
  };

  const commitAll = async () => {
    const todo = (current?.tickets || []).filter(t => isActionable(t, mode));
    for (const t of todo) {
      // Berurutan supaya toast & log rapi dan tidak membebani server.
      await commitTicket(t); // eslint-disable-line no-await-in-loop
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try { await logout(); } finally { navigate('/admin/login', { replace: true }); }
  };

  const ModeTabs = ({ dark = false }) => (
    <div className={`grid ${consumptionAllowed ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 p-1.5 rounded-xl ${dark ? 'bg-white/15 backdrop-blur' : 'bg-white shadow-sm'}`}>
      {[['checkin', 'Check In'], ...(consumptionAllowed ? [['consumption', 'Konsumsi']] : [])].map(([m, label]) => (
        <button key={m} type="button" onClick={() => switchMode(m)}
          className={`h-10 rounded-lg text-sm font-semibold transition-colors ${
            mode === m
              ? (dark ? 'bg-white text-[#002B5C]' : 'bg-[#002B5C] text-white')
              : (dark ? 'text-white' : 'text-slate-700 hover:bg-slate-50')}`}>
          {label}
        </button>
      ))}
    </div>
  );

  const eventName = currentEvent ? (currentEvent.name_id || currentEvent.name_en) : '';

  // ================= LAYAR PILIH EVENT =================
  if (view === 'pick') {
    return (
      <div className="min-h-screen bg-slate-100">
        <div className="bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3">
          {!isUsher && (
            <Link to="/admin" className="p-2 -ml-2 hover:bg-slate-100 rounded-lg" aria-label="Kembali ke admin">
              <ArrowLeftIcon className="w-5 h-5 text-slate-600" />
            </Link>
          )}
          <h1 className="font-semibold text-slate-900 flex-1">Scanner Check-in</h1>
          <button onClick={handleLogout} disabled={loggingOut}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-white bg-[#E31937] rounded-lg hover:bg-[#c41530] disabled:opacity-50">
            <LogOutIcon className="w-4 h-4" />{loggingOut ? 'Memproses...' : 'Keluar'}
          </button>
        </div>

        <div className="max-w-lg mx-auto p-4 space-y-4">
          {!isHttps && (
            <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg flex gap-3 text-sm">
              <AlertTriangleIcon className="w-5 h-5 text-yellow-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-yellow-800">Kamera memerlukan HTTPS</p>
                <p className="text-yellow-700">Tanpa HTTPS gunakan input manual di layar scanner.</p>
              </div>
            </div>
          )}

          <ModeTabs />

          <div className="bg-white rounded-xl p-4 shadow-sm space-y-3">
            <div>
              <label htmlFor="scan-event" className="block text-sm font-semibold text-slate-700 mb-2">Pilih Event</label>
              <select id="scan-event" value={selectedEvent} onChange={e => setSelectedEvent(e.target.value)}
                className="w-full h-11 px-3 border border-slate-300 rounded-lg bg-white">
                <option value="">-- Pilih Event --</option>
                {events.map(e => <option key={e.id} value={e.id}>{e.name_id || e.name_en}</option>)}
              </select>
            </div>

            {mode === 'consumption' && selectedEvent && (
              <div>
                <label htmlFor="scan-session" className="block text-sm font-semibold text-slate-700 mb-2">Sesi Konsumsi</label>
                {!sessions.length ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
                    Belum ada sesi konsumsi yang terbuka untuk event ini. Hubungi admin.
                  </p>
                ) : (
                  <select id="scan-session" value={sessionId} onChange={e => setSessionId(e.target.value)}
                    className="w-full h-11 px-3 border border-slate-300 rounded-lg bg-white">
                    <option value="">-- Pilih Sesi --</option>
                    {sessions.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.summary?.consumed || 0}/{s.summary?.registered || 0})</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {mode === 'checkin' && stats && (
              <div className="pt-3 border-t border-slate-100 flex justify-between text-sm">
                <span className="text-slate-500">Sudah check-in</span>
                <span className="font-semibold text-slate-900">{stats.checked_in || 0} / {stats.total || 0}</span>
              </div>
            )}
          </div>

          {canScan ? (
            <button type="button" onClick={() => setView('scan')}
              className="w-full h-12 rounded-xl bg-[#002B5C] text-white font-bold flex items-center justify-center gap-2 active:scale-[.98]">
              <CameraIcon className="w-5 h-5" />Buka Scanner
            </button>
          ) : (
            <div className="border-2 border-dashed border-slate-300 rounded-xl py-8 px-4 text-center text-sm text-slate-500">
              {mode === 'consumption' && selectedEvent
                ? 'Pilih sesi konsumsi untuk membuka kamera scanner.'
                : 'Pilih event terlebih dahulu untuk membuka kamera scanner.'}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ================= LAYAR SCANNER =================
  return (
    <div className="fixed inset-0 bg-black text-white overflow-hidden">
      <style>{`
        #qr-reader{width:100%;height:100%;border:0!important;overflow:hidden}
        #qr-reader video{position:absolute;inset:0;width:100%!important;height:100%!important;object-fit:cover}
        #qr-reader img,#qr-reader #qr-shaded-region,#qr-reader div[id$="__dashboard"],#qr-reader div[id$="__header_message"]{display:none!important}
        @keyframes pkag-laser{0%,100%{top:10%}50%{top:90%}}
        @keyframes pkag-up{from{transform:translateY(40px);opacity:0}}
        @media (prefers-reduced-motion:reduce){.pkag-anim{animation:none!important}}
      `}</style>

      {/* html5-qrcode memaksa `position: relative` pada #qr-reader, jadi ukuran
          layar penuh diberikan oleh wrapper ini (kalau tidak, tingginya jadi 0). */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,#1e293b,#020617)]">
        <div id="qr-reader" />
      </div>
      <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(#000a,transparent_28%,transparent_72%,#000a)]" />

      {/* Bar atas */}
      <div className="absolute top-0 inset-x-0 z-10 p-3 space-y-2.5 max-w-lg mx-auto">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setView('pick')}
            className="flex-1 flex items-center gap-2 bg-white/15 backdrop-blur rounded-xl px-3 py-2 text-left min-w-0">
            <ArrowLeftIcon className="w-4 h-4 shrink-0" />
            <span className="min-w-0">
              <small className="block text-[11px] opacity-75">
                Event{mode === 'consumption' && activeSession ? ` · ${activeSession.name}` : ''}
              </small>
              <span className="block font-bold truncate">{eventName}</span>
            </span>
          </button>
          {cameras.length > 1 && (
            <button type="button" aria-label="Ganti kamera" onClick={() => setCamIdx(i => (i + 1) % cameras.length)}
              className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur grid place-items-center">
              <RefreshIcon className="w-5 h-5" />
            </button>
          )}
          <button type="button" aria-label="Keluar" onClick={handleLogout}
            className="w-11 h-11 rounded-xl bg-[#E31937] grid place-items-center">
            <LogOutIcon className="w-5 h-5" />
          </button>
        </div>
        <ModeTabs dark />
      </div>

      {/* Bingkai scan */}
      <div className="absolute left-1/2 top-1/2 w-[min(68vw,270px)] aspect-square -translate-x-1/2 -translate-y-[46%] z-[5] pointer-events-none">
        <i className="absolute top-0 left-0 w-10 h-10 border-4 border-white border-r-0 border-b-0 rounded-md" />
        <i className="absolute top-0 right-0 w-10 h-10 border-4 border-white border-l-0 border-b-0 rounded-md" />
        <i className="absolute bottom-0 left-0 w-10 h-10 border-4 border-white border-r-0 border-t-0 rounded-md" />
        <i className="absolute bottom-0 right-0 w-10 h-10 border-4 border-white border-l-0 border-t-0 rounded-md" />
        {!cameraError && (
          <div className="pkag-anim absolute left-[8%] right-[8%] h-0.5 bg-blue-400 shadow-[0_0_12px_2px_#60a5fa]"
            style={{ animation: 'pkag-laser 2.2s ease-in-out infinite' }} />
        )}
      </div>

      <div className="absolute inset-x-0 bottom-28 z-[5] text-center text-sm px-6">
        <b className="block text-base">Arahkan kamera ke QR tiket</b>
        <span>{mode === 'checkin' ? 'Mode Check In' : 'Mode Konsumsi'}
          {mode === 'checkin' && stats ? ` · ${stats.checked_in || 0}/${stats.total || 0} hadir` : ''}</span>
        {cameraError && (
          <div className="mt-3 inline-flex flex-col items-center gap-2 text-xs bg-amber-500/20 border border-amber-500/60 text-amber-100 rounded-lg px-3 py-2">
            <span>{cameraError} Gunakan input manual (tombol kanan bawah).</span>
            <button type="button" onClick={() => setCameraRetry(n => n + 1)} className="font-semibold underline">Coba lagi</button>
          </div>
        )}
      </div>

      <button type="button" aria-label="Input manual" onClick={() => setManualOpen(true)}
        className="absolute right-5 bottom-6 z-10 w-16 h-16 rounded-full bg-white text-[#002B5C] grid place-items-center shadow-[0_8px_24px_#0008] active:scale-95">
        <SearchIcon className="w-7 h-7" />
      </button>

      {manualOpen && (
        <ManualSearch eventId={selectedEvent} onPick={openCode} onClose={() => setManualOpen(false)} />
      )}

      {current && (
        <ResultSheet
          data={current}
          mode={mode}
          sessionName={activeSession?.name}
          onCommit={commitTicket}
          onCommitAll={commitAll}
          onClose={closeSheet}
        />
      )}
    </div>
  );
}

// ================= INPUT MANUAL =================
function ManualSearch({ eventId, onPick, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); return undefined; }
    setLoading(true);
    const t = setTimeout(() => {
      api.get(`/checkin/search/${eventId}`, { params: { q: term } })
        .then(r => setResults(r.data.data || []))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q, eventId]);

  const submit = (e) => {
    e.preventDefault();
    if (results[0]) onPick(results[0].ticket_code);
    else if (/^PKAG-/i.test(q.trim())) onPick(q.trim());
  };

  return (
    <div className="absolute inset-0 z-20 bg-slate-900/60 flex items-end justify-center text-slate-900"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-labelledby="manual-title"
        className="w-full max-w-lg bg-white rounded-t-2xl p-4 pb-6 max-h-[85%] flex flex-col"
        style={{ animation: 'pkag-up .22s ease-out' }}>
        <div className="flex items-center justify-between mb-3">
          <h3 id="manual-title" className="text-lg font-bold">Input Manual</h3>
          <button type="button" onClick={onClose} aria-label="Tutup" className="w-9 h-9 rounded-full bg-slate-100 grid place-items-center">
            <XIcon className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={submit} className="flex gap-2">
          <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)} autoComplete="off"
            placeholder="Nama / email / kode tiket"
            className="flex-1 h-12 px-3 border border-slate-300 rounded-xl text-base" />
          <button type="submit" aria-label="Cari" className="px-4 rounded-xl bg-[#002B5C] text-white grid place-items-center">
            <SearchIcon className="w-5 h-5" />
          </button>
        </form>
        <div className="mt-3 overflow-auto flex flex-col gap-2">
          {q.trim().length < 2 ? (
            <p className="text-sm text-slate-500 text-center py-3">Ketik minimal 2 huruf nama, email, atau kode tiket.</p>
          ) : loading && !results.length ? (
            <p className="text-sm text-slate-500 text-center py-3">Mencari...</p>
          ) : !results.length ? (
            <p className="text-sm text-slate-500 text-center py-3">Pendaftar tidak ditemukan.</p>
          ) : results.map(r => (
            <button key={r.ticket_code} type="button" onClick={() => onPick(r.ticket_code)}
              className="flex items-center gap-3 text-left bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 hover:border-slate-300">
              <span className="w-10 h-10 rounded-full bg-[#002B5C] text-white grid place-items-center font-bold shrink-0">
                {(r.full_name || '?').trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-sm truncate">{r.full_name}</b>
                <span className="block text-xs text-slate-500 truncate">{r.email} · {r.ticket_code}</span>
              </span>
              <em className="not-italic text-xs font-bold text-[#002B5C] whitespace-nowrap">
                {r.checked_in}/{r.tickets} hadir
              </em>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ================= LEMBAR HASIL =================
function ResultSheet({ data, mode, sessionName, onCommit, onCommitAll, onClose }) {
  const tickets = data.tickets || [];
  const total = tickets.length;
  const checked = tickets.filter(t => t.check_in_status === 'checked_in').length;
  const consumed = tickets.filter(t => t.consumption === 'consumed').length;
  const left = tickets.filter(t => isActionable(t, mode)).length;
  const allDone = tickets.every(t => isDone(t, mode));
  const [runningAll, setRunningAll] = useState(false);
  const reg = data.registration || {};

  const runAll = async () => {
    setRunningAll(true);
    try { await onCommitAll(); } finally { setRunningAll(false); }
  };

  return (
    <div className="absolute inset-0 z-30 bg-slate-100 text-slate-900 flex flex-col" style={{ animation: 'pkag-up .25s ease-out' }}>
      <div className="bg-[#002B5C] text-white px-4 pt-4 pb-5">
        <div className="max-w-lg mx-auto">
          <div className="flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <b className="block text-lg truncate">{reg.full_name}</b>
              <span className="block text-xs opacity-80 truncate">
                {reg.ticket_code}{reg.division ? ` · ${reg.division}` : reg.organization ? ` · ${reg.organization}` : ''}
              </span>
            </div>
            <span className="text-[11px] font-bold bg-white text-[#002B5C] rounded-full px-2.5 py-1 whitespace-nowrap">
              {mode === 'checkin' ? 'Check In' : (sessionName || 'Konsumsi')}
            </span>
            <button type="button" onClick={onClose} aria-label="Tutup" className="w-9 h-9 rounded-full bg-white/15 grid place-items-center">
              <XIcon className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 mt-4">
            {mode === 'checkin' ? (
              <>
                <Stat label="Tiket teregistrasi" value={total} />
                <Stat label="Sudah Check In" value={`${checked}/${total}`} highlight />
              </>
            ) : (
              <>
                <Stat label="Sudah Check In" value={`${checked}/${total}`} />
                <Stat label="Konsumsi diambil" value={`${consumed}/${total}`} highlight />
              </>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-lg w-full mx-auto flex items-center gap-3 flex-wrap text-xs text-slate-500 px-4 pt-3 pb-1">
        {data.natal ? (
          ['dewasa', 'anak', 'pendamping'].map(k => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <i className={`w-2.5 h-2.5 rounded-sm ${CATEGORY_STYLE[k].avatar.split(' ')[0]}`} />{CATEGORY_STYLE[k].label}
            </span>
          ))
        ) : <span>Tiket pada QR ini</span>}
        {left > 0 && <span className="ml-auto">Geser kartu ke kanan →</span>}
      </div>

      <div className="flex-1 overflow-auto px-4 pt-2 pb-4">
        <div className="max-w-lg mx-auto flex flex-col gap-2.5">
          {allDone && (
            <div className="text-center py-5 text-slate-500">
              <div className="w-16 h-16 rounded-full bg-green-100 text-green-600 grid place-items-center mx-auto mb-2">
                <CheckIcon className="w-8 h-8" />
              </div>
              <b className="text-slate-700">Semua tiket sudah {mode === 'checkin' ? 'check in' : 'mengambil konsumsi'}</b>
            </div>
          )}
          {tickets.map(t => (
            <SwipeCard key={t.ticket_code} ticket={t} mode={mode} natal={data.natal}
              highlighted={t.ticket_code === data.scanned_code && total > 1 && !data.natal}
              disabled={runningAll} onCommit={onCommit} />
          ))}
        </div>
      </div>

      <div className="bg-white border-t border-slate-200 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="max-w-lg mx-auto flex flex-col gap-2.5">
          {total > 1 && (
            <SlideToConfirm
              disabled={!left || runningAll}
              label={runningAll ? 'Memproses...'
                : left ? (mode === 'checkin' ? `Geser untuk Check In semua (${left})` : `Geser untuk ambil konsumsi semua (${left})`)
                  : 'Semua tiket selesai'}
              onConfirm={runAll}
            />
          )}
          <button type="button" onClick={onClose} className="h-12 rounded-xl bg-slate-100 text-[#002B5C] font-bold">
            Scan tiket berikutnya
          </button>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div className="bg-white/10 rounded-xl px-3 py-2.5">
      <span className="text-xs opacity-85">{label}</span>
      <b className={`block text-2xl leading-tight ${highlight ? 'text-green-300' : ''}`}>{value}</b>
    </div>
  );
}

// Kartu peserta: geser ke kanan > 35% lebar kartu = check-in / ambil konsumsi.
function SwipeCard({ ticket: t, mode, natal, highlighted, disabled, onCommit }) {
  const done = isDone(t, mode);
  const actionable = isActionable(t, mode);
  const style = (natal && CATEGORY_STYLE[t.category]) || DEFAULT_STYLE;
  const rowRef = useRef(null);
  const drag = useRef({ active: false, x0: 0, dx: 0 });
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);

  const width = () => rowRef.current?.offsetWidth || 300;
  const locked = !actionable || saving || disabled;

  const down = (e) => {
    if (locked) return;
    drag.current = { active: true, x0: e.clientX, dx: 0 };
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    if (!drag.current.active) return;
    const v = Math.max(0, e.clientX - drag.current.x0);
    drag.current.dx = v;
    setDx(v);
  };
  const up = async () => {
    if (!drag.current.active) return;
    drag.current.active = false;
    setDragging(false);
    if (drag.current.dx > width() * 0.35) {
      setDx(width());
      setSaving(true);
      await onCommit(t);
      setSaving(false);
    }
    setDx(0);
  };

  const name = t.attendee_name || `Tiket ${t.ticket_no}`;
  const sub = natal
    ? [style.label, t.category === 'anak' && t.age != null && t.age !== '' ? `${t.age} th` : null, t.relation].filter(Boolean).join(' · ')
    : `Tiket ${t.ticket_no} · ${t.ticket_code}`;

  let pill;
  if (mode === 'checkin') pill = done ? 'Sudah Check In' : 'Belum Check In';
  else if (done) pill = 'Konsumsi Diambil';
  else if (t.consumption === 'ready') pill = 'Belum Ambil';
  else pill = 'Belum terdaftar';

  return (
    <div ref={rowRef} className="relative rounded-xl overflow-hidden shrink-0">
      <div className="absolute inset-0 bg-green-600 text-white flex items-center gap-2 pl-5 font-bold"
        style={{ opacity: Math.min(1, dx / (width() * 0.35)) }}>
        <CheckIcon className="w-5 h-5" />{mode === 'checkin' ? 'Check In' : 'Ambil Konsumsi'}
      </div>
      <div
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className={`relative flex items-center gap-3 p-3.5 rounded-xl border-l-[6px] select-none touch-pan-y ${style.card}
          ${dragging ? '' : 'transition-transform duration-200'}
          ${done ? 'opacity-50 grayscale-[.5]' : ''} ${locked ? '' : 'cursor-grab active:cursor-grabbing'}
          ${highlighted ? 'ring-2 ring-[#002B5C]/40' : ''}`}
        style={{ transform: `translateX(${dx}px)` }}
      >
        <span className={`w-10 h-10 rounded-full grid place-items-center shrink-0 ${style.avatar}`}>
          <UserIcon className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0">
          <b className="block text-[15px] truncate">{name}</b>
          <span className="block text-xs text-slate-600 truncate">{sub}</span>
        </span>
        <span className={`text-[11px] font-bold rounded-full px-2.5 py-1 whitespace-nowrap ${
          done ? 'bg-green-600 text-white' : actionable ? 'bg-white text-slate-600' : 'bg-slate-200 text-slate-500'}`}>
          {saving ? 'Menyimpan...' : pill}
        </span>
        {actionable && !saving && <span className="text-slate-400 text-lg" aria-hidden>›</span>}
      </div>
    </div>
  );
}

// Tombol geser untuk menyelesaikan semua tiket sekaligus.
function SlideToConfirm({ label, disabled, onConfirm }) {
  const trackRef = useRef(null);
  const drag = useRef({ active: false, x0: 0, x: 0 });
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const max = () => (trackRef.current?.offsetWidth || 300) - 56;

  const down = (e) => {
    if (disabled) return;
    drag.current = { active: true, x0: e.clientX, x: 0 };
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    if (!drag.current.active) return;
    const v = Math.min(max(), Math.max(0, e.clientX - drag.current.x0));
    drag.current.x = v;
    setX(v);
  };
  const up = () => {
    if (!drag.current.active) return;
    drag.current.active = false;
    setDragging(false);
    if (drag.current.x > max() * 0.85) {
      setX(max());
      onConfirm();
      setTimeout(() => setX(0), 600);
    } else setX(0);
  };

  return (
    <div ref={trackRef} className={`relative h-14 rounded-full bg-[#002B5C] overflow-hidden select-none touch-none ${disabled ? 'opacity-45' : ''}`}>
      <div className={`absolute inset-y-0 left-0 bg-green-600 rounded-full ${dragging ? '' : 'transition-all duration-300'}`}
        style={{ width: 56 + x }} />
      <div className="absolute inset-0 grid place-items-center text-white font-bold text-sm pl-10 pr-3 text-center">{label}</div>
      <div
        role="button" tabIndex={disabled ? -1 : 0} aria-label={label}
        onKeyDown={(e) => { if (!disabled && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onConfirm(); } }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className={`absolute top-1 w-12 h-12 rounded-full bg-white text-[#002B5C] grid place-items-center font-extrabold shadow ${
          disabled ? '' : 'cursor-grab'} ${dragging ? '' : 'transition-all duration-300'}`}
        style={{ left: 4 + x }}
      >
        »
      </div>
    </div>
  );
}
