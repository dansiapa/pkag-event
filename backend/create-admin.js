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

// Admin credentials
const email = 'pkag@astra.co.id';
const username = 'adminpkag';
const fullName = 'Administrator PKAG';
const password = 'Pkag2026Astra';
const hash = bcrypt.hashSync(password, 12);

// Check hash
console.log('Password:', password);
console.log('Hash:', hash);
console.log('Verify:', bcrypt.compareSync(password, hash));

// Delete old and insert new
db.run("DELETE FROM users WHERE username = ?", [username]);
db.run(`
  INSERT INTO users (username, password_hash, full_name, email, role, login_attempts)
  VALUES (?, ?, ?, ?, 'admin', 0)
`, [username, hash, fullName, email]);

// Verify insert
const result = db.exec("SELECT username, password_hash FROM users WHERE username = ?", [username]);
console.log('DB Record:', result);

const data = db.export();
fs.writeFileSync(dbPath, Buffer.from(data));

console.log('\n✅ Admin created!');
console.log('   Username: adminpkag');
console.log('   Password: Pkag2026Astra');
process.exit(0);
