/**
 * Helper format waktu WIB (GMT+7) untuk tampilan modul absensi.
 * Modul ini terpisah dari aplikasi event dan hanya dipakai di /absensi/*.
 */

const pad = (n) => String(n).padStart(2, '0');

/** Ambil komponen WIB dari sebuah Date. */
function wibParts(date) {
  const d = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    year: get('year'), month: get('month'), day: get('day'),
    hour, minute: get('minute'), second: get('second'),
  };
}

/** Jam WIB sekarang, format 'HH:mm:ss'. */
export function wibNowTime(date = new Date()) {
  const p = wibParts(date);
  return `${p.hour}:${p.minute}:${p.second}`;
}

/** Tanggal WIB sekarang, format 'YYYY-MM-DD'. */
export function wibToday(date = new Date()) {
  const p = wibParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

/** 'Selasa, 22 September 2026 08:12:00 WIB' dari Date. */
export function wibNowDisplay(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const p = wibParts(d);
  const dayName = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', weekday: 'short' }).format(d);
  const hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const idx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dayName);
  const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  return `${hari[idx >= 0 ? idx : 0]}, ${Number(p.day)} ${bulan[Number(p.month) - 1]} ${p.year} ${p.hour}:${p.minute}:${p.second} WIB`;
}

/**
 * Format nilai waktu yang dikirim backend (sudah berupa WIB 'YYYY-MM-DD HH:mm:ss').
 * style: 'full' | 'datetime' | 'time' | 'date'
 */
export function formatWib(value, style = 'datetime') {
  if (!value) return '-';
  const str = String(value).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return str;

  const [, year, month, day, hour, minute] = m;
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const bulanPanjang = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  switch (style) {
    case 'time':
      return `${hour}:${minute} WIB`;
    case 'date':
      return `${Number(day)} ${bulan[Number(month) - 1]} ${year}`;
    case 'full':
      return `${Number(day)} ${bulanPanjang[Number(month) - 1]} ${year}, ${hour}:${minute} WIB`;
    case 'datetime':
    default:
      return `${day}-${month}-${year} ${hour}:${minute} WIB`;
  }
}

/** Jam singkat 'HH:mm' tanpa label WIB (untuk ruang sempit di tabel). */
export function wibTimeOnly(value) {
  if (!value) return '-';
  const m = String(value).trim().match(/(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '-';
}

/** Label zona waktu standar modul absensi. */
export const WIB_LABEL = 'WIB (GMT+7)';
