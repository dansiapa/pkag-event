/**
 * Status periode registrasi event (registration_start / registration_end, ISO UTC).
 * Server tetap memvalidasi; ini hanya untuk tampilan.
 * @returns {{ state: 'open' | 'not_yet' | 'closed', start: string|null, end: string|null }}
 */
export function registrationWindow(event, now = Date.now()) {
  const start = event?.registration_start || null;
  const end = event?.registration_end || null;
  if (start && now < Date.parse(start)) return { state: 'not_yet', start, end };
  if (end && now > Date.parse(end)) return { state: 'closed', start, end };
  return { state: 'open', start, end };
}

/** Tanggal + jam dalam WIB, mis. "20 Desember 2026, 09.00 WIB". */
export function formatWib(iso, language = 'id') {
  return new Date(iso).toLocaleString(language === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }) + ' WIB';
}
