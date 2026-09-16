import { Resend } from 'resend';
import { generateQRBuffer } from './qr.js';

// Email dikirim via Resend (https://resend.com).
// Env var yang dibutuhkan:
//   RESEND_API_KEY  - API key dari dashboard Resend
//   MAIL_FROM       - alamat pengirim, mis: "PKAG Event <no-reply@nawala-team.net>"
//   APP_URL         - base URL aplikasi, mis: https://pkag-event.nawala-team.net
const resendApiKey = process.env.RESEND_API_KEY;
const mailFrom = process.env.MAIL_FROM || 'PKAG Event <onboarding@resend.dev>';
const appUrl = (process.env.APP_URL || process.env.FRONTEND_URL || '').replace(/\/+$/, '');

const resend = resendApiKey ? new Resend(resendApiKey) : null;

export const isMailerConfigured = () => Boolean(resend);

export const buildTicketUrl = (ticketCode) =>
  appUrl ? `${appUrl}/ticket/${ticketCode}` : `/ticket/${ticketCode}`;

const formatEventDate = (date) => {
  if (!date) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta'
    }).format(new Date(date));
  } catch {
    return String(date);
  }
};

const escapeHtml = (value) => String(value ?? '-')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Bangun HTML email tiket (QR ditampilkan inline via cid:)
const buildTicketHtml = ({ fullName, eventName, eventDate, location, ticketCode, ticketCount, ticketUrl }) => `
<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,Helvetica,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px;">
    <div style="background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
      <div style="background:#002B5C;padding:24px;text-align:center;">
        <h1 style="margin:0;color:#ffffff;font-size:20px;">E-Tiket Anda</h1>
        <p style="margin:6px 0 0;color:#c9d6e8;font-size:14px;">${escapeHtml(eventName)}</p>
      </div>

      <div style="padding:24px;text-align:center;border-bottom:1px dashed #e2e8f0;">
        <p style="margin:0 0 16px;color:#64748b;font-size:14px;">Tunjukkan QR code ini kepada petugas saat check-in</p>
        <img src="cid:ticket-qr" alt="QR Code Tiket" width="220" height="220"
             style="display:block;margin:0 auto;border:8px solid #ffffff;border-radius:12px;" />
        <p style="margin:16px 0 0;font-family:Consolas,monospace;font-size:18px;font-weight:700;color:#002B5C;letter-spacing:1px;">${escapeHtml(ticketCode)}</p>
      </div>

      <div style="padding:24px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;color:#334155;">
          <tr><td style="padding:8px 0;color:#64748b;">Nama</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(fullName)}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Jumlah Tiket</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(ticketCount)} orang</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Tanggal</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(formatEventDate(eventDate))}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Lokasi</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(location || '-')}</td></tr>
        </table>

        <div style="margin-top:24px;text-align:center;">
          <a href="${escapeHtml(ticketUrl)}"
             style="display:inline-block;background:#E31937;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 28px;border-radius:10px;">
            Lihat E-Tiket Online
          </a>
        </div>

        <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;text-align:center;line-height:1.6;">
          Simpan email ini atau link di atas. QR code juga bisa dibuka ulang kapan saja melalui link tersebut.
        </p>
      </div>
    </div>

    <p style="margin:16px 0 0;color:#94a3b8;font-size:12px;text-align:center;">
      Email ini dikirim otomatis. Mohon tidak membalas email ini.
    </p>
  </div>
</body>
</html>`;
const buildTicketText = ({ fullName, eventName, eventDate, location, ticketCode, ticketCount, ticketUrl }) =>
  [
    'E-TIKET ANDA',
    `Event   : ${eventName || '-'}`,
    `Nama    : ${fullName || '-'}`,
    `Tiket   : ${ticketCount} orang`,
    `Kode    : ${ticketCode}`,
    `Tanggal : ${formatEventDate(eventDate)}`,
    `Lokasi  : ${location || '-'}`,
    '',
    `Buka e-tiket online (berisi QR code): ${ticketUrl}`,
    '',
    'Tunjukkan QR code kepada petugas saat check-in.'
  ].join('\n');

/**
 * Kirim email e-tiket berisi QR code (inline attachment) + link tiket permanen.
 * Tidak pernah throw - mengembalikan { sent, error } supaya kegagalan email
 * tidak membatalkan proses pendaftaran.
 */
export async function sendTicketEmail({ to, fullName, eventName, eventDate, location, ticketCode, ticketCount = 1 }) {
  if (!resend) {
    console.warn('Mailer: RESEND_API_KEY belum diset, email tiket dilewati');
    return { sent: false, error: 'Email belum dikonfigurasi (RESEND_API_KEY kosong)' };
  }
  if (!to) {
    return { sent: false, error: 'Alamat email peserta kosong' };
  }

  const ticketUrl = buildTicketUrl(ticketCode);

  try {
    const qrBuffer = await generateQRBuffer(ticketCode);
    const payload = { fullName, eventName, eventDate, location, ticketCode, ticketCount, ticketUrl };

    const { data, error } = await resend.emails.send({
      from: mailFrom,
      to: [to],
      subject: `E-Tiket ${eventName || 'Event'} - ${ticketCode}`,
      html: buildTicketHtml(payload),
      text: buildTicketText(payload),
      attachments: [
        { filename: `tiket-${ticketCode}.png`, content: qrBuffer, contentId: 'ticket-qr' }
      ]
    });

    if (error) {
      console.error('Mailer: Resend error', error);
      return { sent: false, error: error.message || 'Gagal mengirim email' };
    }

    return { sent: true, id: data?.id };
  } catch (err) {
    console.error('Mailer: sendTicketEmail error', err);
    return { sent: false, error: err.message || 'Gagal mengirim email' };
  }
}

export default { sendTicketEmail, isMailerConfigured, buildTicketUrl };
