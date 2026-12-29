/**
 * Kirim SATU email uji (contoh e-tiket berisi QR) lewat konfigurasi mailer aktif.
 *
 *   node scripts/mail-check.js <alamat-tujuan>
 *   docker compose exec app node scripts/mail-check.js <alamat-tujuan>
 *
 * Memakai env yang sama dengan aplikasi: MAIL_DRIVER, SMTP_*, MAIL_FROM, RESEND_API_KEY.
 * Tidak menyentuh database.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Muat api/.env sederhana (bila dijalankan di luar Docker), tanpa menimpa env yang sudah ada
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const to = process.argv[2];
if (!to || !to.includes('@')) {
  console.error('Usage: node scripts/mail-check.js <alamat-email-tujuan>');
  process.exit(1);
}

const { sendTicketEmail, isMailerConfigured } = await import('../utils/mailer.js');

const driver = (process.env.MAIL_DRIVER || (process.env.SMTP_HOST ? 'smtp' : 'resend')).toLowerCase();
console.log(`Jalur email : ${driver}`);
if (driver === 'smtp') {
  console.log(`SMTP        : ${process.env.SMTP_HOST || '(kosong)'}:${process.env.SMTP_PORT || 587} user=${process.env.SMTP_USER || '-'}`);
}
console.log(`Pengirim    : ${process.env.MAIL_FROM || '(bawaan)'}`);
console.log(`Tujuan      : ${to}`);

if (!isMailerConfigured()) {
  console.error('\n❌ Mailer belum dikonfigurasi (isi SMTP_HOST atau RESEND_API_KEY).');
  process.exit(1);
}

const result = await sendTicketEmail({
  to,
  fullName: 'Peserta Uji',
  eventName: 'Uji Email PKAG Event',
  eventDate: new Date().toISOString(),
  location: 'Uji lokal',
  tickets: [{ code: 'PKAG-TEST00000001', no: 1 }],
  ticketCount: 1,
});

if (result.sent) {
  console.log(`\n✅ Terkirim (id: ${result.id}). Cek inbox / folder Spam.`);
  process.exit(0);
}
console.error(`\n❌ Gagal: ${result.error}`);
process.exit(1);
