/**
 * Kirim email e-tiket untuk satu pendaftaran + catat hasilnya di tabel
 * `registrations` (email_status, email_error, email_attempts, email_sent_at,
 * email_last_attempt_at). Dipakai saat pendaftaran baru dan saat admin
 * menekan "Kirim Ulang".
 *
 * Data tiket dibaca ulang dari database, jadi isi email kirim ulang sama
 * dengan email pertama:
 *  - Registrasi Natal (tiket menyimpan kategori peserta) -> SATU QR (kode utama)
 *    + daftar peserta.
 *  - Event biasa -> satu QR per tiket.
 */
import db from '../database/db.js';
import { sendTicketEmail, isMailerConfigured } from './mailer.js';
import { CATEGORY_LABEL } from './natal.js';

const MAX_ERROR_LEN = 500;

export async function sendRegistrationTicketEmail(registrationId, { to } = {}) {
  const reg = await db.prepare(`
    SELECT r.*, e.name_id AS event_name_id, e.name_en AS event_name_en,
           e.event_date, e.location
    FROM registrations r
    JOIN events e ON r.event_id = e.id
    WHERE r.id = ?
  `).get(registrationId);
  if (!reg) return { sent: false, error: 'Pendaftaran tidak ditemukan', notFound: true };

  const rows = await db.prepare(`
    SELECT ticket_code, ticket_no, attendee_name, category
    FROM event_tickets WHERE registration_id = ? ORDER BY ticket_no ASC
  `).all(registrationId);

  const natal = rows.some((t) => t.category);
  const participants = natal
    ? rows.map((t) => ({
        name: t.attendee_name,
        category: t.category,
        category_label: CATEGORY_LABEL[t.category] || t.category,
      }))
    : null;
  const tickets = natal || !rows.length
    ? [{ code: reg.ticket_code, no: 1 }]
    : rows.map((t, i) => ({ code: t.ticket_code, no: t.ticket_no ?? i + 1 }));

  const recipient = String(to || reg.email || '').trim().toLowerCase();

  let result;
  if (!isMailerConfigured()) {
    // Tetap panggil supaya pesan error-nya konsisten dengan mailer
    result = await sendTicketEmail({ to: recipient });
  } else {
    result = await sendTicketEmail({
      to: recipient,
      fullName: reg.full_name,
      eventName: reg.event_name_id || reg.event_name_en,
      eventDate: reg.event_date,
      location: reg.location,
      tickets,
      ticketCount: reg.ticket_count || tickets.length,
      participants,
    });
  }

  const status = result.sent ? 'sent' : (isMailerConfigured() ? 'failed' : 'skipped');
  const error = result.sent ? null : String(result.error || 'Gagal mengirim email').slice(0, MAX_ERROR_LEN);

  try {
    await db.prepare(`
      UPDATE registrations
      SET email_status = ?,
          email_error = ?,
          email_attempts = COALESCE(email_attempts, 0) + 1,
          email_last_attempt_at = CURRENT_TIMESTAMP,
          email_sent_at = ${result.sent ? 'CURRENT_TIMESTAMP' : 'email_sent_at'}
      WHERE id = ?
    `).run(status, error, registrationId);
  } catch (e) {
    // Kegagalan mencatat status tidak boleh membatalkan proses utama
    console.error('Gagal mencatat status email pendaftaran:', e.message || e);
  }

  return { ...result, status, error };
}
