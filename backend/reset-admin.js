import initSqlJs from 'sql.js';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, 'database', 'pkag-event.db');

const SQL = await initSqlJs();
const buffer = fs.readFileSync(dbPath);
const db = new SQL.Database(buffer);

// Hash password baru
const newPassword = 'Admin@123';
const hash = bcrypt.hashSync(newPassword, 12);

db.run("UPDATE users SET password_hash = ?, login_attempts = 0, locked_until = NULL WHERE username = 'admin'", [hash]);

const data = db.export();
fs.writeFileSync(dbPath, Buffer.from(data));

console.log('✅ Admin password reset to: Admin@123');
process.exit(0);
