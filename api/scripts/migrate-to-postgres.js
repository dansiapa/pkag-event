/**
 * Salin SEMUA data dari Turso/libSQL (SQLite) ke PostgreSQL — dijalankan sekali
 * saat pindah ke AWS. Dari folder api/:
 *
 *   node scripts/migrate-to-postgres.js            # target harus kosong
 *   node scripts/migrate-to-postgres.js --replace  # KOSONGKAN target dulu lalu isi ulang
 *
 * Sumber (libSQL):
 *   SOURCE_TURSO_DATABASE_URL / SOURCE_TURSO_AUTH_TOKEN
 *     (bawaan: TURSO_DATABASE_URL / TURSO_AUTH_TOKEN)
 *   SOURCE_ABSENSI_TURSO_DATABASE_URL / SOURCE_ABSENSI_TURSO_AUTH_TOKEN
 *     (bawaan: ABSENSI_TURSO_* lalu sumber event)
 * Target (PostgreSQL):
 *   DATABASE_URL, DATABASE_SSL (lihat database/driver.js)
 *
 * Perilaku:
 *   - Skema target dibuat otomatis (sama seperti saat aplikasi start).
 *   - Semua dalam SATU transaksi: gagal di tengah → target tetap kosong.
 *   - ID dipertahankan; sequence id disetel ulang setelahnya.
 *   - Nilai yang tidak cocok tipe (mis. teks '' di kolom angka) → NULL, dilaporkan.
 *   - Baris yatim (FOREIGN KEY ke data yang sudah tidak ada) dilewati & dilaporkan.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.join(__dirname, '..');

// Muat api/.env sederhana (tanpa dotenv) SEBELUM import modul DB
const envPath = path.join(apiDir, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
process.chdir(apiDir); // file:local.db relatif ke folder api/

const REPLACE = process.argv.includes('--replace');
if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL (PostgreSQL target) belum diisi.');
  process.exit(1);
}

const src = {
  eventUrl: process.env.SOURCE_TURSO_DATABASE_URL || process.env.TURSO_DATABASE_URL,
  eventToken: process.env.SOURCE_TURSO_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || '',
};
src.absensiUrl = process.env.SOURCE_ABSENSI_TURSO_DATABASE_URL || process.env.ABSENSI_TURSO_DATABASE_URL || src.eventUrl;
src.absensiToken = process.env.SOURCE_ABSENSI_TURSO_AUTH_TOKEN || process.env.ABSENSI_TURSO_AUTH_TOKEN || src.eventToken;
if (!src.eventUrl) {
  console.error('❌ Sumber Turso belum diisi (SOURCE_TURSO_DATABASE_URL atau TURSO_DATABASE_URL).');
  process.exit(1);
}

const { createClient } = await import('@libsql/client');
const { default: pg } = await import('pg');

// ---- Target: cek kosong, lalu buat skema lewat modul aplikasi (mode postgres) ----
const target = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: (() => {
    const mode = String(process.env.DATABASE_SSL || 'disable').toLowerCase();
    if (['disable', 'false', 'off'].includes(mode)) return false;
    if (mode.startsWith('verify')) {
      return { rejectUnauthorized: true, ca: fs.readFileSync(process.env.DATABASE_SSL_CA || '/etc/ssl/certs/rds-global-bundle.pem', 'utf8') };
    }
    return { rejectUnauthorized: false };
  })(),
});
await target.connect();

const publicTables = async () => (await target.query(
  "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
)).rows.map((r) => r.table_name);

let existing = 0;
for (const t of await publicTables()) {
  existing += Number((await target.query(`SELECT COUNT(*) AS n FROM "${t}"`)).rows[0].n);
}
if (existing > 0 && !REPLACE) {
  console.error(`❌ Database target sudah berisi ${existing} baris. Jalankan dengan --replace untuk mengosongkannya dulu.`);
  process.exit(1);
}

process.env.DB_DRIVER = 'postgres';
const { initDatabase } = await import('../database/db.js');
const { initAbsensiDatabase } = await import('../database/absensiDb.js');
await initDatabase();
await initAbsensiDatabase();

const targetTables = await publicTables();
// Kosongkan semua (termasuk admin absensi bawaan yang di-seed saat init)
await target.query(`TRUNCATE ${targetTables.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);

// ---- Metadata target: kolom + tipe, dan urutan FK (tabel induk dulu) ----
const colInfo = {};
for (const r of (await target.query(
  "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'"
)).rows) {
  (colInfo[r.table_name] ||= {})[r.column_name] = r.data_type;
}
const deps = {};
for (const r of (await target.query(`
  SELECT tc.table_name AS child, ccu.table_name AS parent
  FROM information_schema.table_constraints tc
  JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name
  WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
`)).rows) {
  if (r.child !== r.parent) (deps[r.child] ||= new Set()).add(r.parent);
}
const ordered = [];
const visit = (t, seen = new Set()) => {
  if (ordered.includes(t) || seen.has(t)) return;
  seen.add(t);
  for (const p of deps[t] || []) visit(p, seen);
  ordered.push(t);
};
targetTables.forEach((t) => visit(t));

// ---- Sumber ----
const sources = [{ label: 'event', client: createClient({ url: src.eventUrl, authToken: src.eventToken }) }];
if (src.absensiUrl !== src.eventUrl) {
  sources.push({ label: 'absensi', client: createClient({ url: src.absensiUrl, authToken: src.absensiToken }) });
}
const tableSource = {};
for (const s of sources) {
  const names = (await s.client.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")).rows.map((r) => r.name);
  for (const n of names) {
    // Absensi_* dari sumber absensi bila dipisah; sisanya dari sumber event
    const preferAbsensi = n.startsWith('absensi_') && s.label === 'absensi';
    if (!tableSource[n] || preferAbsensi) tableSource[n] = s;
  }
}

const NUMERIC = new Set(['bigint', 'integer', 'smallint', 'double precision', 'real', 'numeric']);
const coerce = (value, type, stats) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (NUMERIC.has(type) && typeof value === 'string') {
    const s = value.trim();
    if (s !== '' && !Number.isNaN(Number(s))) return Number(s);
    if (s !== '') stats.coerced++;
    return null;
  }
  if (type === 'text' && typeof value !== 'string') return String(value);
  return value;
};

// ---- Salin ----
const report = [];
await target.query('BEGIN');
try {
  for (const table of ordered) {
    const s = tableSource[table];
    if (!s) continue;
    const rows = (await s.client.execute(`SELECT * FROM "${table}" ORDER BY rowid`)).rows;
    const stats = { table, source: rows.length, inserted: 0, skipped: 0, coerced: 0, firstError: null, dropped: [] };
    if (rows.length) {
      const cols = Object.keys(rows[0]).filter((c) => colInfo[table]?.[c]);
      stats.dropped = Object.keys(rows[0]).filter((c) => !colInfo[table]?.[c]);
      const colSql = cols.map((c) => `"${c}"`).join(', ');
      const valueRows = rows.map((row) => cols.map((c) => coerce(row[c], colInfo[table][c], stats)));
      const insertMany = async (chunk) => {
        const params = [];
        const tuples = chunk.map((vals) => `(${vals.map((v) => { params.push(v); return `$${params.length}`; }).join(', ')})`);
        await target.query(`INSERT INTO "${table}" (${colSql}) VALUES ${tuples.join(', ')}`, params);
      };
      // Per 200 baris; bila satu kelompok gagal (mis. baris yatim FK), ulangi per baris
      for (let i = 0; i < valueRows.length; i += 200) {
        const chunk = valueRows.slice(i, i + 200);
        await target.query('SAVEPOINT chunk');
        try {
          await insertMany(chunk);
          await target.query('RELEASE SAVEPOINT chunk');
          stats.inserted += chunk.length;
          continue;
        } catch {
          await target.query('ROLLBACK TO SAVEPOINT chunk');
        }
        for (const vals of chunk) {
          await target.query('SAVEPOINT one');
          try {
            await insertMany([vals]);
            await target.query('RELEASE SAVEPOINT one');
            stats.inserted++;
          } catch (e) {
            await target.query('ROLLBACK TO SAVEPOINT one');
            stats.skipped++;
            stats.firstError ||= e.message;
          }
        }
      }
    }
    // Sequence id lanjut dari id terbesar
    if (colInfo[table]?.id) {
      await target.query(`SELECT setval(pg_get_serial_sequence('"${table}"', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM "${table}"`);
    }
    report.push(stats);
  }
  await target.query('COMMIT');
} catch (e) {
  await target.query('ROLLBACK');
  console.error('❌ Migrasi dibatalkan, target tidak diubah:', e.message);
  process.exit(1);
}

// ---- Laporan ----
console.log('\nTabel'.padEnd(34) + 'Sumber  Masuk  Lewat  Nilai→NULL');
for (const r of report) {
  console.log(`${r.table.padEnd(33)}${String(r.source).padStart(6)} ${String(r.inserted).padStart(6)} ${String(r.skipped).padStart(6)} ${String(r.coerced).padStart(11)}`);
  if (r.firstError) console.log(`   ↳ contoh baris dilewati: ${r.firstError}`);
  if (r.dropped.length) console.log(`   ↳ kolom sumber TIDAK disalin (tidak ada di skema target): ${r.dropped.join(', ')}`);
}
const missing = Object.keys(tableSource).filter((t) => !colInfo[t]);
if (missing.length) console.log(`\n⚠️  Tabel sumber tanpa pasangan di target (tidak disalin): ${missing.join(', ')}`);
const skipped = report.reduce((a, r) => a + r.skipped, 0);
console.log(skipped ? `\n⚠️  Selesai dengan ${skipped} baris dilewati — periksa laporan di atas.` : '\n✅ Migrasi selesai tanpa baris dilewati.');
await target.end();
process.exit(0);
