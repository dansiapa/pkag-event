/**
 * Reset MFA seorang admin — dijalankan manual dari folder api/ bila admin
 * kehilangan HP authenticator DAN tidak bisa memakai kode email:
 *
 *   node scripts/reset-mfa.js event   <username>   # admin panel event (tabel users)
 *   node scripts/reset-mfa.js absensi <username>   # admin absensi (tabel absensi_users)
 *
 * Setelah direset, saat login berikutnya admin diminta scan QR baru untuk
 * mendaftarkan authenticator lagi. Memakai DB dari api/.env — cek dulu targetnya.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.join(__dirname, '..');

// Muat api/.env sederhana (tanpa dependensi dotenv) SEBELUM import modul DB
const envPath = path.join(apiDir, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
// URL file relatif (file:local.db) harus relatif ke folder api/, bukan cwd.
process.chdir(apiDir);

const [scope, username] = process.argv.slice(2);
if (!['event', 'absensi'].includes(scope) || !username) {
  console.error('Usage: node scripts/reset-mfa.js <event|absensi> <username>');
  process.exit(1);
}

let db; let table; let dbUrl;
if (scope === 'event') {
  const mod = await import('../database/db.js');
  await mod.initDatabase();
  db = mod.default; table = 'users'; dbUrl = process.env.TURSO_DATABASE_URL;
} else {
  const mod = await import('../database/absensiDb.js');
  await mod.initAbsensiDatabase();
  db = mod.default; table = 'absensi_users';
  dbUrl = process.env.ABSENSI_TURSO_DATABASE_URL || process.env.TURSO_DATABASE_URL;
}

const user = await db.prepare(`SELECT id, username, role FROM ${table} WHERE username = ? COLLATE NOCASE`).get(username);
if (!user) {
  console.error(`❌ User "${username}" tidak ditemukan di tabel ${table}.`);
  process.exit(1);
}

await db.prepare(`
  UPDATE ${table} SET mfa_enabled = 0, mfa_secret = NULL, mfa_last_step = NULL,
    mfa_email_code = NULL, mfa_email_expires = NULL, mfa_email_sent_at = NULL,
    mfa_failed = 0, mfa_locked_until = NULL
  WHERE id = ?
`).run(user.id);

console.log(`\n✅ MFA "${user.username}" (${scope}, role ${user.role}) direset.`);
console.log('   Login berikutnya akan meminta scan QR authenticator baru.');
console.log(`   DB: ${dbUrl}\n`);
process.exit(0);
