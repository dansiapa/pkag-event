import { create } from 'zustand';
import api from '../utils/api';
import { DEFAULT_SITE } from './defaults';
import { deepMerge } from './helpers';

export const PREVIEW_KEY = 'pkag-site-preview';

// Mode pratinjau: admin menyimpan draf ke localStorage lalu membuka situs
// dengan ?preview=1. Flag disimpan di sessionStorage agar tetap aktif saat
// berpindah halaman di tab tersebut.
function readPreview() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('preview') === '1') sessionStorage.setItem(PREVIEW_KEY, '1');
    if (params.get('preview') === '0') sessionStorage.removeItem(PREVIEW_KEY);
    if (sessionStorage.getItem(PREVIEW_KEY) !== '1') return null;
    const draft = JSON.parse(localStorage.getItem(PREVIEW_KEY) || 'null');
    return draft && typeof draft === 'object' ? draft : null;
  } catch {
    return null;
  }
}

export function exitPreview() {
  try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* ignore */ }
  window.location.href = window.location.pathname;
}

let inflight = null;

export const useSiteStore = create((set, get) => ({
  site: DEFAULT_SITE,
  saved: null,
  events: [],
  settings: {},
  loaded: false,
  preview: false,

  load: async (force = false) => {
    if (get().loaded && !force) return;
    if (inflight && !force) return inflight;
    inflight = Promise.all([
      api.get('/site/config').catch(() => null),
      api.get('/events').catch(() => null),
      api.get('/settings').catch(() => null),
    ]).then(([c, e, st]) => {
      const saved = c?.data?.data?.config || null;
      const draft = readPreview();
      set({
        saved,
        site: deepMerge(DEFAULT_SITE, draft || saved || {}),
        preview: !!draft,
        events: e?.data?.data || [],
        settings: st?.data?.data || {},
        loaded: true,
      });
    }).finally(() => { inflight = null; });
    return inflight;
  },
}));

// Event utama: dipilih admin (id), atau event aktif terdekat yang belum lewat.
export function pickEvent(events, eventId) {
  if (eventId) {
    const e = events.find((x) => String(x.id) === String(eventId));
    if (e) return e;
  }
  const now = Date.now();
  const upcoming = events
    .filter((e) => new Date(e.event_date).getTime() > now)
    .sort((a, b) => new Date(a.event_date) - new Date(b.event_date));
  return upcoming[0] || events[0] || null;
}
