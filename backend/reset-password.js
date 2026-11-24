import initSqlJs from 'sql.js';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, 'database', 'pkag-event.db');

// Usage: node reset-password.js <username> <newPassword>
const username = process.argv[2] || 'adminpkag';
const newPassword = process.argv[3] || 'ChangeMe@123';

const SQL = await initSqlJs();
const buffer = fs.readFileSync(dbPath);
const db = new SQL.Database(buffer);

const hash = bcrypt.hashSync(newPassword, 12);

db.run(
  "UPDATE users SET password_hash = ?, login_attempts = 0, locked_until = NULL WHERE username = ?",
  [hash, username]
);

// Confirm a row was actually updated
const res = db.exec("SELECT username FROM users WHERE username = ?", [username]);
if (!res.length || !res[0].values.length) {
  console.error(`❌ No user found with username "${username}" — nothing changed.`);
  process.exit(1);
}

const data = db.export();
fs.writeFileSync(dbPath, Buffer.from(data));

console.log(`✅ Password reset for "${username}" to: ${newPassword}`);
console.log('   Log in and change it immediately.');
process.exit(0);
