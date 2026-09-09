import { createClient } from '@libsql/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN
});

// Admin credentials
const email = 'pkag@astra.co.id';
const username = 'adminpkag';
const fullName = 'Administrator PKAG';
const password = 'Pkag2026Astra';
const hash = bcrypt.hashSync(password, 12);

console.log('Creating admin user...');
console.log('Password:', password);
console.log('Verify hash:', bcrypt.compareSync(password, hash));

try {
  // Delete old admin if exists
  await client.execute({
    sql: "DELETE FROM users WHERE username = ?",
    args: [username]
  });

  // Insert new admin
  await client.execute({
    sql: `INSERT INTO users (username, password_hash, full_name, email, role, login_attempts)
          VALUES (?, ?, ?, ?, 'admin', 0)`,
    args: [username, hash, fullName, email]
  });

  // Verify insert
  const result = await client.execute({
    sql: "SELECT id, username, role FROM users WHERE username = ?",
    args: [username]
  });
  console.log('DB Record:', result.rows[0]);

  console.log('\n✅ Admin created!');
  console.log('   Username: adminpkag');
  console.log('   Password: Pkag2026Astra');
} catch (err) {
  console.error('Error:', err.message);
}

process.exit(0);
