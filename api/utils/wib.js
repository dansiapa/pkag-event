/**
 * Helper waktu WIB (GMT+7 / Asia/Jakarta) untuk modul ABSENSI.
 *
 * PENTING: server (Vercel) & database (Turso) berjalan pada UTC.
 * Karena itu JANGAN memakai CURRENT_TIMESTAMP untuk mencatat absensi —
 * hasilnya UTC dan akan salah 7 jam. Semua penulisan waktu absensi WAJIB
 * lewat helper ini supaya tersimpan sebagai jam WIB.
 *
 * Modul ini TERPISAH dari aplikasi event utama dan tidak mengubah
 * cara kerja waktu di aplikasi utama.
 */

export const WIB_TIMEZONE = 'Asia/Jakarta';
export const WIB_LABEL = 'WIB (GMT+7)';

/**
 * Ambil komponen tanggal/jam di zona WIB dari sebuah Date.
 * Memakai Intl (bukan penjumlahan manual) agar selalu akurat
 * walau aturan zona waktu berubah di masa depan.
 */
function wibParts(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  // 'en-CA' bisa menghasilkan hour '24' pada tengah malam di sebagian runtime.
  const hour = get('hour') === '24' ? '00' : get('hour');

  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour,
    minute: get('minute'),
    second: get('second'),
  };
}

/** 'YYYY-MM-DD' menurut WIB. */
export function wibDate(date = new Date()) {
  const p = wibParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

/** 'HH:mm:ss' menurut WIB. */
export function wibTime(date = new Date()) {
  const p = wibParts(date);
  return `${p.hour}:${p.minute}:${p.second}`;
}

/** 'HH:mm' menurut WIB. */
export function wibTimeShort(date = new Date()) {
  const p = wibParts(date);
  return `${p.hour}:${p.minute}`;
}

/** 'YYYY-MM-DD HH:mm:ss' menurut WIB — dipakai sebagai nilai kolom waktu. */
export function wibDateTime(date = new Date()) {
  const p = wibParts(date);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

const ID_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ID_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

/** 'Selasa, 22 September 2026 08:12:00 WIB' — siap tampil di UI/export. */
export function wibDisplay(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const p = wibParts(d);
  const dayName = new Intl.DateTimeFormat('en-US', { timeZone: WIB_TIMEZONE, weekday: 'short' }).format(d);
  const dayIdx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dayName);
  const nama = ID_HARI[dayIdx >= 0 ? dayIdx : 0];
  const bulan = ID_BULAN[Number(p.month) - 1] || p.month;
  return `${nama}, ${Number(p.day)} ${bulan} ${p.year} ${p.hour}:${p.minute}:${p.second} WIB`;
}

/**
 * Kumpulan nilai waktu WIB yang disimpan bersama setiap record absensi,
 * agar data punya detail tanggal & jam GMT+7 secara eksplisit.
 */
export function wibStamp(date = new Date()) {
  return {
    datetime: wibDateTime(date),      // '2026-09-22 08:12:00'
    date: wibDate(date),              // '2026-09-22'
    time: wibTime(date),              // '08:12:00'
    timeShort: wibTimeShort(date),    // '08:12'
    display: wibDisplay(date),        // 'Selasa, 22 September 2026 08:12:00 WIB'
    label: WIB_LABEL,                 // 'WIB (GMT+7)'
  };
}

/** Ambil komponen WIB dari nilai yang tersimpan (teks 'YYYY-MM-DD HH:mm:ss'). */
export function parseWib(value) {
  if (!value) return null;
  const str = String(value).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const [, year, month, day, hour, minute, second = '00'] = m;
  return {
    year, month, day, hour, minute, second,
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}:${second}`,
    timeShort: `${hour}:${minute}`,
    datetime: `${year}-${month}-${day} ${hour}:${minute}:${second}`,
  };
}

/**
 * Ubah nilai WIB yang tersimpan menjadi serialisasi siap kirim ke frontend.
 * `iso` diberi sufiks +07:00 agar konsumen (mis. new Date()) tahu offsetnya.
 */
export function wibPayload(value) {
  const p = parseWib(value);
  if (!p) return null;
  return {
    datetime: p.datetime,                              // '2026-09-22 08:12:00'
    iso: `${p.datetime.replace(' ', 'T')}+07:00`,      // '2026-09-22T08:12:00+07:00'
    date: p.date,                                      // '2026-09-22'
    time: p.time,                                      // '08:12:00'
    time_short: p.timeShort,                           // '08:12'
    label: WIB_LABEL,                                  // 'WIB (GMT+7)'
    display: `${p.datetime} WIB`,                      // '2026-09-22 08:12:00 WIB'
  };
}

/**
 * Rentang UTC untuk sebuah tanggal WIB — dipakai bila perlu membandingkan
 * dengan kolom ber-UTC. Awal hari WIB = 17:00 UTC hari sebelumnya.
 */
export function wibDayRangeUtc(dateStr) {
  const p = parseWib(`${dateStr} 00:00:00`);
  if (!p) return null;
  const startUtc = new Date(Date.UTC(
    Number(p.year), Number(p.month) - 1, Number(p.day), 0, 0, 0
  ).valueOf() - 7 * 60 * 60 * 1000);
  const endUtc = new Date(startUtc.valueOf() + 24 * 60 * 60 * 1000 - 1);
  return {
    startUtc: startUtc.toISOString(),
    endUtc: endUtc.toISOString(),
  };
}
