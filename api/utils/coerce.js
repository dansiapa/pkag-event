/**
 * Konversi nilai "longgar" (dari FormData/multer, JSON, atau query string)
 * menjadi boolean. Semua nilai以下 dianggap SALAH:
 *   false, 'false', '0', 0, 'off', 'no', '', null, undefined
 * Selain itu dianggap BENAR.
 *
 * Diperlukan karena checkbox HTML saat dikirim via FormData hanya terkirim
 * kalau tercentang, dan nilainya berupa string — bukan boolean.
 */
export function toBool(value, fallback = false) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const s = String(value).trim().toLowerCase();
  if (s === '' || s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
  return true;
}

/**
 * Konversi menjadi integer dengan batas bawah/atas (default: 1..50).
 * Nilai tidak valid (NaN, teks) jatuh ke `fallback`.
 */
export function toInt(value, { min = 1, max = 50, fallback = min } = {}) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

export default { toBool, toInt };