/**
 * Buat (atau reset password) akun admin event — dijalankan manual dari folder api/:
 *   node scripts/create-admin.js <username> "<Nama Lengkap>" [email] [password]
 *
 * - Password dikosongkan -> dibuatkan acak (huruf besar, kecil, angka) & dicetak.
 * - Username sudah ada -> role diset 'admin', password direset, akun diaktifkan & di-unlock.
 * - Memakai DB dari api/.env (TURSO_DATABASE_URL); cek dulu targetnya sebelum menjalankan.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.join(__dirname, '..');

// Muat api/.env sederhana (tanpa dependensi dotenv) SEBELUM import db.js
const envPath = path.join(apiDir, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
// URL file relatif (file:local.db) harus relatif ke folder api/, bukan cwd.
process.chdir(apiDir);

const [username, fullName, email = null, givenPassword] = process.argv.slice(2);
if (!username || !fullName) {
  console.error('Usage: node scripts/create-admin.js <username> "<Nama Lengkap>" [email] [password]');
  process.exit(1);
}
if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
  console.error('Username harus 3-50 karakter: huruf, angka, underscore.');
  process.exit(1);
}

function randomPassword() {
  const pick = (set, n) => Array.from(crypto.randomBytes(n), b => set[b % set.length]).join('');
  const raw = pick('ABCDEFGHJKLMNPQRSTUVWXYZ', 3) + pick('abcdefghijkmnpqrstuvwxyz', 6) + pick('23456789', 3);
  return raw.split('').sort(() => crypto.randomInt(3) - 1).join('');
}

const password = givenPassword || randomPassword();
if (password.length < 8 || !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
  console.error('Password minimal 8 karakter dan memuat huruf besar, kecil, dan angka.');
  process.exit(1);
}

const { default: bcrypt } = await import('bcryptjs');
const { default: db, initDatabase } = await import('../database/db.js');
const { default: config } = await import('../config.js');

await initDatabase();

const hash = await bcrypt.hash(password, config.password.saltRounds);
const existing = await db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(username);

if (existing) {
  await db.prepare(`
    UPDATE users SET password_hash = ?, full_name = ?, email = COALESCE(?, email), role = 'admin',
      is_active = 1, login_attempts = 0, locked_until = NULL, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(hash, fullName, email, existing.id);
  console.log(`\n✅ User "${username}" diperbarui menjadi admin (password direset).`);
} else {
  await db.prepare(`
    INSERT INTO users (username, password_hash, full_name, email, role, multi_login)
    VALUES (?, ?, ?, ?, 'admin', 1)
  `).run(username, hash, fullName, email);
  console.log(`\n✅ Admin "${username}" dibuat.`);
}

console.log(`   Username : ${username}`);
console.log(`   Password : ${password}`);
// Tampilkan target DB tanpa password (Postgres: host/nama DB; Turso: URL).
function dbTarget() {
  if (String(process.env.DB_DRIVER || "").toLowerCase() === "postgres") {
    try {
      const u = new URL(process.env.DATABASE_URL || "");
      return `postgres://${u.hostname}:${u.port || 5432}${u.pathname}`;
    } catch { return "postgres (DATABASE_URL tidak valid)"; }
  }
  return process.env.TURSO_DATABASE_URL || "(TURSO_DATABASE_URL kosong)";
}
console.log(`   DB       : ${dbTarget()}\n`);
process.exit(0);
