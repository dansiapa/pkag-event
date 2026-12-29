import api from '../utils/api';
import { getImageUrl } from '../utils/imageUrl';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

// Gabung nilai tersimpan di atas bawaan. Array diganti utuh (bukan digabung),
// karena urutan & isi daftar (section, menu, kartu) adalah pilihan admin.
export function deepMerge(base, over) {
  if (over === undefined) return base;
  if (!isObj(base) || !isObj(over)) return over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = deepMerge(base[k], v);
  return out;
}

// Teks dwibahasa: string atau { id, en }.
export function tx(value, lang = 'id', fallback = '') {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string') return value || fallback;
  if (isObj(value)) return value[lang] || value.id || value.en || fallback;
  return fallback;
}

// Referensi aset: "asset:<uuid>" (unggahan admin) atau URL biasa.
export function assetUrl(ref) {
  if (!ref || typeof ref !== 'string') return '';
  if (ref.startsWith('asset:')) return `${api.defaults.baseURL}/site/assets/${ref.slice(6)}`;
  return getImageUrl(ref) || '';
}

// Hanya izinkan tautan aman: path relatif, http(s), mailto, tel, wa.me.
export function safeHref(href) {
  const h = String(href || '').trim();
  if (!h) return '';
  if (h.startsWith('/') && !h.startsWith('//')) return h;
  if (h.startsWith('#')) return h;
  if (/^(https?:|mailto:|tel:)/i.test(h)) return h;
  return '';
}

export const isExternal = (href) => /^(https?:|mailto:|tel:)/i.test(href || '');

export function fontStack(font, fallback = 'system-ui, sans-serif') {
  if (!font) return fallback;
  if (font.source === 'upload' && font.asset) return `"site-font-${font.asset.replace(/^asset:/, '')}", ${fallback}`;
  if (font.family) return `"${font.family}", ${fallback}`;
  return fallback;
}

// Ganti {date}, {event} di teks template.
export function fillTemplate(text, vars) {
  return String(text || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
}

export const uid = (prefix = 's') => `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
