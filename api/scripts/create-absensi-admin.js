/**
 * Buat (atau reset password) akun admin modul Absensi — dijalankan manual dari folder api/:
 *   node scripts/create-absensi-admin.js <username> "<Nama Lengkap>" [email] [password]
 *
 * - Password dikosongkan -> dibuatkan acak (huruf besar, kecil, angka) & dicetak sekali.
 * - Akun wajib mengganti password saat login pertama di /absensi/login.
 * - Username sudah ada -> role diset 'admin', password direset, akun diaktifkan & di-unlock
 *   (bisa dipakai saat admin lupa password / terkunci). MFA tidak diubah; untuk itu
 *   pakai scripts/reset-mfa.js absensi <username>.
 * - Memakai DB yang sama dengan aplikasi (env, atau api/.env bila ada). Cek baris "DB"
 *   di keluaran untuk memastikan targetnya benar.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.join(__dirname, '..');

// Muat api/.env sederhana (tanpa dependensi dotenv) SEBELUM import absensiDb.js
const envPath = path.join(apiDir, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
// URL file relatif (file:local.db) harus relatif ke folder api/, bukan cwd.
process.chdir(apiDir);

const [username, fullName, emailArg, givenPassword] = process.argv.slice(2);
if (!username || !fullName) {
  console.error('Usage: node scripts/create-absensi-admin.js <username> "<Nama Lengkap>" [email] [password]');
  process.exit(1);
}

const { default: bcrypt } = await import('bcryptjs');
const { default: absensiDb, initAbsensiDatabase, ABSENSI_USERNAME_RE, isStrongPassword } =
  await import('../database/absensiDb.js');
const { wibStamp } = await import('../utils/wib.js');

if (!ABSENSI_USERNAME_RE.test(username)) {
  console.error('Username harus 3-50 karakter: huruf, angka, underscore.');
  process.exit(1);
}

function randomPassword() {
  const pick = (set, n) => Array.from(crypto.randomBytes(n), (b) => set[b % set.length]).join('');
  const raw = pick('ABCDEFGHJKLMNPQRSTUVWXYZ', 3) + pick('abcdefghijkmnpqrstuvwxyz', 6) + pick('23456789', 3);
  // Fisher-Yates dengan crypto.randomInt
  const a = raw.split('');
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.join('');
}

const password = givenPassword || randomPassword();
if (!isStrongPassword(password)) {
  console.error('Password minimal 8 karakter dan memuat huruf besar, kecil, dan angka.');
  process.exit(1);
}
const email = emailArg ? String(emailArg).trim().toLowerCase() : null;

function dbTarget() {
  if (String(process.env.DB_DRIVER || '').toLowerCase() === 'postgres') {
    try {
      const u = new URL(process.env.ABSENSI_DATABASE_URL || process.env.DATABASE_URL || '');
      return `postgres://${u.hostname}:${u.port || 5432}${u.pathname}`;
    } catch { return 'postgres (DATABASE_URL tidak valid)'; }
  }
  return process.env.ABSENSI_TURSO_DATABASE_URL || process.env.TURSO_DATABASE_URL || '(TURSO_DATABASE_URL kosong)';
}

try {
  await initAbsensiDatabase();

  if (email) {
    const taken = await absensiDb
      .prepare('SELECT id FROM absensi_users WHERE LOWER(email) = ? AND LOWER(username) <> LOWER(?)')
      .get(email, username);
    if (taken) {
      console.error(`Email ${email} sudah dipakai akun absensi lain.`);
      process.exit(1);
    }
  }

  const hash = await bcrypt.hash(password, 12);
  const now = wibStamp().datetime;
  const existing = await absensiDb.prepare('SELECT id FROM absensi_users WHERE LOWER(username) = LOWER(?)').get(username);

  if (existing) {
    await absensiDb.prepare(`
      UPDATE absensi_users SET password_hash = ?, full_name = ?, email = COALESCE(?, email), role = 'admin',
        is_active = 1, login_attempts = 0, locked_until = NULL, must_change_password = 1, updated_at = ?
      WHERE id = ?
    `).run(hash, fullName, email, now, existing.id);
    console.log(`\n✅ Akun absensi "${username}" diperbarui menjadi admin (password direset).`);
  } else {
    await absensiDb.prepare(`
      INSERT INTO absensi_users
        (username, password_hash, full_name, email, role, is_active, must_change_password, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'admin', 1, 1, ?, ?)
    `).run(username, hash, fullName, email, now, now);
    console.log(`\n✅ Admin absensi "${username}" dibuat.`);
  }

  console.log(`   Username : ${username}`);
  console.log(`   Password : ${password}`);
  console.log(`   DB       : ${dbTarget()}`);
  console.log('   Login di /absensi/login — password wajib diganti saat login pertama.\n');
  process.exit(0);
} catch (err) {
  console.error('❌ Gagal:', err.message);
  process.exit(1);
}
