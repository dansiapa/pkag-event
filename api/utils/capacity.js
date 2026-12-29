// Hitungan kuota event, SELALU dihitung dari tiket yang terdaftar (bukan dari
// kolom available_tickets yang bisa melenceng saat kapasitas diedit).
//
// Natal Astra:
//   - Kuota Umum (total_tickets)     -> tiket kategori 'dewasa' (atau tanpa kategori)
//   - Kuota Natal Anak (natal_anak_quota) -> tiket kategori 'anak' DAN 'pendamping'
// Event biasa: semua tiket memakai kuota umum (tiketnya tanpa kategori).
//
// Pendaftaran lama tanpa baris event_tickets dihitung dari registrations.ticket_count.

export const ANAK_QUOTA_CATEGORIES = ['anak', 'pendamping'];
const ANAK_IN = `('anak', 'pendamping')`;

/** Peserta memakai kuota Natal Anak? (anak + pendamping anak) */
export const usesAnakQuota = (category) => ANAK_QUOTA_CATEGORIES.includes(category);

/**
 * Subquery SQL jumlah tiket terdaftar. `ev` = ekspresi id event
 * (mis. 'events.id' untuk subquery berkorelasi).
 */
export const mainUsedSql = (ev) => `((SELECT COUNT(*) FROM event_tickets t
    WHERE t.event_id = ${ev} AND t.status = 'confirmed'
      AND (t.category IS NULL OR t.category NOT IN ${ANAK_IN}))
  + (SELECT COALESCE(SUM(COALESCE(r.ticket_count, 1)), 0) FROM registrations r
    WHERE r.event_id = ${ev} AND r.status = 'confirmed'
      AND NOT EXISTS (SELECT 1 FROM event_tickets t2 WHERE t2.registration_id = r.id)))`;

export const anakUsedSql = (ev) => `(SELECT COUNT(*) FROM event_tickets t
    WHERE t.event_id = ${ev} AND t.status = 'confirmed' AND t.category IN ${ANAK_IN})`;

/** Jumlah check-in per kuota (tiket yang sudah hadir). */
export const mainCheckedSql = (ev) => `((SELECT COUNT(*) FROM event_tickets t
    WHERE t.event_id = ${ev} AND t.status = 'confirmed' AND t.check_in_status = 'checked_in'
      AND (t.category IS NULL OR t.category NOT IN ${ANAK_IN}))
  + (SELECT COALESCE(SUM(COALESCE(r.ticket_count, 1)), 0) FROM registrations r
    WHERE r.event_id = ${ev} AND r.status = 'confirmed' AND r.check_in_status = 'checked_in'
      AND NOT EXISTS (SELECT 1 FROM event_tickets t2 WHERE t2.registration_id = r.id)))`;

export const anakCheckedSql = (ev) => `(SELECT COUNT(*) FROM event_tickets t
    WHERE t.event_id = ${ev} AND t.status = 'confirmed' AND t.check_in_status = 'checked_in'
      AND t.category IN ${ANAK_IN})`;

/** Kolom tambahan untuk SELECT ... FROM events. */
export const CAPACITY_COLUMNS = `${mainUsedSql('events.id')} AS main_used,
  ${anakUsedSql('events.id')} AS natal_anak_used`;

/** Sinkronkan available_tickets = total_tickets - tiket umum terdaftar. */
export async function syncAvailableTickets(db, eventId = null) {
  const sql = `UPDATE events SET available_tickets = total_tickets - ${mainUsedSql('events.id')}`;
  if (eventId == null) await db.prepare(sql).run();
  else await db.prepare(`${sql} WHERE id = ?`).run(eventId);
}

/** Pemakaian kuota satu event: { mainUsed, anakUsed }. */
export async function getEventUsage(db, eventId) {
  const row = await db.prepare(`SELECT ${mainUsedSql('?')} AS main_used, ${anakUsedSql('?')} AS anak_used`)
    .get(eventId, eventId, eventId);
  return { mainUsed: Number(row?.main_used) || 0, anakUsed: Number(row?.anak_used) || 0 };
}

/**
 * Status check-in event (diatur admin): ditutup manual (checkin_open = 0)
 * atau melewati checkin_until (ISO UTC). NULL = tanpa batas waktu.
 */
export function checkinState(event, now = Date.now()) {
  if (!event) return { open: true };
  if (event.checkin_open != null && Number(event.checkin_open) === 0) return { open: false, reason: 'closed' };
  if (event.checkin_until && now > Date.parse(event.checkin_until)) return { open: false, reason: 'expired', until: event.checkin_until };
  return { open: true, until: event.checkin_until || null };
}
