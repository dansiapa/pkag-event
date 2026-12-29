import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { generateQRBuffer } from './qr.js';

// Email dikirim lewat SALAH SATU jalur (dipilih env MAIL_DRIVER):
//
//   smtp   - server SMTP apa pun (Office 365, Google Workspace, Amazon SES, dll.)
//            SMTP_HOST, SMTP_PORT (587), SMTP_SECURE (true utk 465),
//            SMTP_USER, SMTP_PASS
//   resend - Resend (https://resend.com): RESEND_API_KEY
//
// Bila MAIL_DRIVER kosong: SMTP dipakai jika SMTP_HOST diisi, selain itu Resend.
// Env umum:
//   MAIL_FROM - alamat pengirim, mis: "PKAG Event <no-reply@domain-anda.id>"
//   APP_URL   - base URL aplikasi, mis: https://pkag-event.nawala-team.net
const resendApiKey = process.env.RESEND_API_KEY;
const smtpHost = process.env.SMTP_HOST;
const mailDriver = (process.env.MAIL_DRIVER || (smtpHost ? 'smtp' : 'resend')).toLowerCase();
const appUrl = (process.env.APP_URL || process.env.FRONTEND_URL || '').replace(/\/+$/, '');

const defaultFrom = mailDriver === 'smtp'
  ? (process.env.SMTP_USER ? `PKAG Event <${process.env.SMTP_USER}>` : 'PKAG Event <no-reply@localhost>')
  : 'PKAG Event <onboarding@resend.dev>';
const mailFrom = process.env.MAIL_FROM || defaultFrom;

const resend = mailDriver === 'resend' && resendApiKey ? new Resend(resendApiKey) : null;

const smtpPort = parseInt(process.env.SMTP_PORT, 10) || 587;
const smtp = mailDriver === 'smtp' && smtpHost
  ? nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      // true = TLS langsung (port 465); false = STARTTLS (port 587)
      secure: process.env.SMTP_SECURE
        ? /^(1|true|yes)$/i.test(process.env.SMTP_SECURE)
        : smtpPort === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' }
        : undefined,
      // Batasi waktu tunggu agar request pendaftaran tidak menggantung lama
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 30000,
    })
  : null;

if (mailDriver !== 'smtp' && mailDriver !== 'resend') {
  console.warn(`Mailer: MAIL_DRIVER "${mailDriver}" tidak dikenal (pakai smtp | resend)`);
}

export const isMailerConfigured = () => Boolean(resend || smtp);

const notConfiguredMessage = () => (mailDriver === 'smtp'
  ? 'Email belum dikonfigurasi (SMTP_HOST kosong)'
  : 'Email belum dikonfigurasi (RESEND_API_KEY kosong)');

/**
 * Kirim satu email lewat jalur yang aktif.
 * attachments: [{ filename, content (Buffer), contentType, contentId? }]
 *   contentId diisi -> lampiran inline untuk <img src="cid:...">.
 * Mengembalikan { sent, id?, error? } — tidak pernah throw.
 */
async function deliver({ to, subject, html, text, attachments = [], logTag = '' }) {
  if (!isMailerConfigured()) return { sent: false, error: notConfiguredMessage() };
  if (!to) return { sent: false, error: 'Alamat email kosong' };

  try {
    if (smtp) {
      const info = await smtp.sendMail({
        from: mailFrom,
        to,
        subject,
        html,
        text,
        attachments: attachments.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType,
          ...(a.contentId ? { cid: a.contentId, contentDisposition: 'inline' } : {}),
        })),
      });
      return { sent: true, id: info.messageId };
    }

    // Resend: `content` HARUS string base64. SDK melakukan JSON.stringify apa
    // adanya, sehingga Buffer akan jadi {"type":"Buffer","data":[...]} yang tidak
    // dikenali. Nama field inline yang benar adalah `contentId` (SDK >= 5).
    const { data, error } = await resend.emails.send({
      from: mailFrom,
      to: [to],
      subject,
      html,
      text,
      ...(attachments.length ? {
        attachments: attachments.map((a) => ({
          filename: a.filename,
          content: Buffer.isBuffer(a.content) ? a.content.toString('base64') : a.content,
          contentType: a.contentType,
          ...(a.contentId ? { contentId: a.contentId } : {}),
        })),
      } : {}),
    });
    if (error) {
      console.error(`Mailer: Resend error${logTag}`, error);
      return { sent: false, error: error.message || 'Gagal mengirim email' };
    }
    return { sent: true, id: data?.id };
  } catch (err) {
    console.error(`Mailer: gagal mengirim (${mailDriver})${logTag}`, err);
    return { sent: false, error: err.message || 'Gagal mengirim email' };
  }
}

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

// Bangun blok HTML untuk satu tiket (QR ditampilkan inline via cid:).
// `cid` harus sama dengan contentId attachment-nya (ticket-qr-1, -2, dst).
const buildTicketBlockHtml = ({ ticketCode, ticketNo, ticketTotal, cid }) => `
  <div style="margin:0 0 20px;padding:20px;border:1px solid #e2e8f0;border-radius:12px;text-align:center;">
    ${ticketTotal > 1 ? `<p style="margin:0 0 14px;font-size:13px;font-weight:700;color:#002B5C;text-transform:uppercase;letter-spacing:1px;">Tiket ${ticketNo} dari ${ticketTotal}</p>` : ''}
    <img src="cid:${cid}" alt="QR Code Tiket ${ticketNo}" width="200" height="200"
         style="display:block;margin:0 auto;border:6px solid #ffffff;border-radius:12px;" />
    <p style="margin:14px 0 0;font-family:Consolas,monospace;font-size:16px;font-weight:700;color:#002B5C;letter-spacing:1px;">${escapeHtml(ticketCode)}</p>
  </div>`;

// Bangun HTML email tiket (QR ditampilkan inline via cid:)
// Daftar peserta untuk tiket "1 QR banyak peserta" (registrasi Natal).
const buildParticipantsHtml = (participants) => !participants?.length ? '' : `
  <div style="margin:0 0 8px;padding:16px;border:1px solid #e2e8f0;border-radius:12px;">
    <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:#002B5C;">Peserta (${participants.length} orang)</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;color:#334155;">
      ${participants.map((p, i) => `<tr>
        <td style="padding:4px 0;">${i + 1}. ${escapeHtml(p.name)}</td>
        <td style="padding:4px 0;text-align:right;color:#64748b;">${escapeHtml(p.category_label)}</td>
      </tr>`).join('')}
    </table>
  </div>`;

const buildTicketHtml = ({ fullName, eventName, eventDate, location, tickets, ticketCount, participants }) => `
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

      <div style="padding:24px;border-bottom:1px dashed #e2e8f0;">
        <p style="margin:0 0 16px;color:#64748b;font-size:14px;text-align:center;">
          ${participants?.length
            ? `Satu QR code ini berlaku untuk ${participants.length} peserta. Tunjukkan kepada usher saat check-in.`
            : ticketCount > 1
              ? `Tunjukkan setiap QR code di bawah kepada petugas saat check-in (${ticketCount} tiket).`
              : 'Tunjukkan QR code ini kepada petugas saat check-in'}
        </p>
        ${tickets.map(t => buildTicketBlockHtml({
          ticketCode: t.code,
          ticketNo: t.no,
          ticketTotal: tickets.length,
          cid: `ticket-qr-${t.no}`,
        })).join('')}
        ${buildParticipantsHtml(participants)}
      </div>

      <div style="padding:24px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;color:#334155;">
          <tr><td style="padding:8px 0;color:#64748b;">Nama</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(fullName)}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Jumlah Tiket</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(ticketCount)} orang</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Tanggal</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(formatEventDate(eventDate))}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Lokasi</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(location || '-')}</td></tr>
        </table>

        ${ticketCount > 1 ? `
        <div style="margin-top:24px;text-align:center;">
          <a href="${escapeHtml(buildTicketUrl(tickets[0]?.code))}"
             style="display:inline-block;background:#E31937;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 28px;border-radius:10px;">
            Lihat E-Tiket Online
          </a>
        </div>` : ''}

        <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;text-align:center;line-height:1.6;">
          Simpan email ini atau link di atas. QR code juga bisa dibuka ulang kapan saja melalui link tersebut.<br />
          QR code tersedia juga sebagai <strong>file lampiran</strong> — simpan atau cetak sebagai cadangan.
        </p>
      </div>
    </div>

    <p style="margin:16px 0 0;color:#94a3b8;font-size:12px;text-align:center;">
      Email ini dikirim otomatis. Mohon tidak membalas email ini.
    </p>
  </div>
</body>
</html>`;

const buildTicketText = ({ fullName, eventName, eventDate, location, tickets, ticketCount, participants }) => {
  const list = (tickets || []).map(t =>
    (tickets || []).length > 1 ? `Tiket ${t.no} : ${t.code}` : `Kode    : ${t.code}`
  ).join('\n')
    + (participants?.length
      ? '\nPeserta :\n' + participants.map((p, i) => `  ${i + 1}. ${p.name} (${p.category_label})`).join('\n')
      : '');
  return [
    'E-TIKET ANDA',
    `Event   : ${eventName || '-'}`,
    `Nama    : ${fullName || '-'}`,
    `Tiket   : ${ticketCount} orang`,
    list,
    `Tanggal : ${formatEventDate(eventDate)}`,
    `Lokasi  : ${location || '-'}`,
    '',
    `Buka e-tiket online (berisi QR code): ${buildTicketUrl(tickets?.[0]?.code)}`,
    '',
    'Tunjukkan QR code kepada petugas saat check-in.',
    '',
    'QR code juga dilampirkan sebagai file PNG (tiket-1-....png) dan dapat disimpan atau dicetak sebagai cadangan.'
  ].filter(Boolean).join('\n');
};

/**
 * Kirim email e-tiket berisi SATU QR per tiket (inline attachment) + link tiket.
 * Tidak pernah throw - mengembalikan { sent, error } supaya kegagalan email
 * tidak membatalkan proses pendaftaran.
 *
 * `tickets` = [{ code, no }] — satu entri per tiket. Bila tidak diberikan,
 * diproses sebagai satu tiket dari `ticketCode`.
 */
export async function sendTicketEmail({ to, fullName, eventName, eventDate, location, tickets, ticketCode, ticketCount = 1, participants = null }) {
  if (!isMailerConfigured()) {
    console.warn(`Mailer: ${notConfiguredMessage()}, email tiket dilewati`);
    return { sent: false, error: notConfiguredMessage() };
  }
  if (!to) {
    return { sent: false, error: 'Alamat email peserta kosong' };
  }

  const list = (tickets && tickets.length)
    ? tickets.map((t, i) => ({ code: t.code, no: t.no ?? i + 1 }))
    : [{ code: ticketCode, no: 1 }];
  const payload = { fullName, eventName, eventDate, location, tickets: list, ticketCount, participants };

  try {
    // Satu buffer QR per tiket. Setiap tiket dikirim sebagai DUA part dengan
    // nama file berbeda, karena satu attachment hanya punya satu disposition:
    //   - inline : dipakai oleh <img src="cid:ticket-qr-N"> di body HTML
    //   - file   : lampiran biasa untuk diunduh / dicetak peserta
    const buffers = await Promise.all(list.map(t => generateQRBuffer(t.code)));
    const attachments = list.flatMap((t, i) => {
      const label = ticketCount > 1 ? `tiket-${t.no}-${t.code}.png` : `${t.code}.png`;
      return [
        { filename: label, content: buffers[i], contentType: 'image/png', contentId: `ticket-qr-${t.no}` },
        { filename: label.replace(/\.png$/, '-qr.png'), content: buffers[i], contentType: 'image/png' },
      ];
    });

    return await deliver({
      to,
      subject: `E-Tiket ${eventName || 'Event'} - ${list[0].code}`,
      html: buildTicketHtml(payload),
      text: buildTicketText(payload),
      attachments,
    });
  } catch (err) {
    console.error('Mailer: sendTicketEmail error', err);
    return { sent: false, error: err.message || 'Gagal mengirim email' };
  }
}

/**
 * Kirim kode verifikasi MFA (cadangan bila authenticator tidak tersedia).
 * Tidak pernah throw — mengembalikan { sent, error }.
 */
export async function sendMfaCodeEmail({ to, fullName, code, context = 'Admin PKAG Event' }) {
  if (!isMailerConfigured()) return { sent: false, error: notConfiguredMessage() };
  if (!to) return { sent: false, error: 'Alamat email kosong' };

  const html = `
<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,Helvetica,sans-serif;">
  <div style="max-width:480px;margin:0 auto;padding:24px 16px;">
    <div style="background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
      <div style="background:#002B5C;padding:20px;text-align:center;">
        <h1 style="margin:0;color:#ffffff;font-size:18px;">Kode Verifikasi Login</h1>
        <p style="margin:6px 0 0;color:#c9d6e8;font-size:13px;">${escapeHtml(context)}</p>
      </div>
      <div style="padding:24px;text-align:center;">
        <p style="margin:0 0 16px;color:#334155;font-size:14px;">Halo ${escapeHtml(fullName || 'Admin')}, gunakan kode berikut untuk menyelesaikan login:</p>
        <p style="margin:0;font-family:Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#002B5C;">${escapeHtml(code)}</p>
        <p style="margin:16px 0 0;color:#64748b;font-size:13px;">Kode berlaku 5 menit dan hanya bisa dipakai sekali.</p>
        <p style="margin:16px 0 0;color:#E31937;font-size:12px;line-height:1.6;">
          Jika Anda tidak sedang login, abaikan email ini dan segera ganti password Anda —
          seseorang mungkin sudah mengetahui password Anda.
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `Kode verifikasi login ${context}: ${code}`,
    'Berlaku 5 menit dan hanya bisa dipakai sekali.',
    '',
    'Jika Anda tidak sedang login, abaikan email ini dan segera ganti password Anda.',
  ].join('\n');

  return deliver({
    to,
    subject: `Kode verifikasi login: ${code}`,
    html,
    text,
    logTag: ' (MFA)',
  });
}

export default { sendTicketEmail, sendMfaCodeEmail, isMailerConfigured, buildTicketUrl };
