import { useEffect, useState } from 'react';
import api from './api';

// Batas idle (menit) untuk timer auto-logout di browser, diambil dari server
// (env SESSION_IDLE_MINUTES / ABSENSI_SESSION_IDLE_MINUTES) supaya sama dengan
// sesi server. Default 5 menit sampai server menjawab / bila gagal.
const DEFAULT_MINUTES = 5;
let cache = null;
let pending = null;

function load() {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = fetch(`${api.defaults.baseURL}/session-config`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { cache = j?.data || null; return cache; })
      .catch(() => null)
      .finally(() => { pending = null; });
  }
  return pending;
}

/** Durasi idle dalam milidetik. kind: 'admin' | 'absensi'. */
export function useIdleMs(kind = 'admin') {
  const pick = (c) => {
    const n = Number(kind === 'absensi' ? c?.absensi_idle_minutes : c?.idle_minutes);
    return (Number.isFinite(n) && n > 0 ? n : DEFAULT_MINUTES) * 60 * 1000;
  };
  const [ms, setMs] = useState(() => pick(cache));
  useEffect(() => {
    let alive = true;
    load().then((c) => { if (alive && c) setMs(pick(c)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  return ms;
}
