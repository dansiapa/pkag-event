/**
 * Driver database: libSQL/Turso (bawaan) ATAU PostgreSQL (mis. AWS RDS).
 *
 * Seluruh kode aplikasi menulis SQL bergaya SQLite (placeholder `?`,
 * `COLLATE NOCASE`, `CURRENT_TIMESTAMP`, tipe INTEGER/DATETIME, dst.).
 * Bila DB_DRIVER=postgres, client di sini menerjemahkan dialek itu ke
 * PostgreSQL secara otomatis, sehingga route tidak perlu diubah.
 *
 * Client yang dikembalikan meniru API @libsql/client yang dipakai aplikasi:
 *   execute(sql) | execute(sql, args) | execute({ sql, args })
 *     → { rows, rowsAffected, lastInsertRowid }
 *   batch(statements, mode)  — satu transaksi
 *   migrate(statements)      — satu transaksi
 *
 * Env:
 *   DB_DRIVER=postgres                 (bawaan: libsql)
 *   DATABASE_URL=postgres://user:pass@host:5432/dbname
 *   ABSENSI_DATABASE_URL=...           (opsional; bawaan = DATABASE_URL)
 *   DATABASE_SSL=disable|require|verify  (bawaan: disable; RDS → verify)
 *   DATABASE_SSL_CA=/path/ca.pem       (untuk verify; image Docker sudah
 *                                       membawa bundle CA RDS)
 *   DATABASE_POOL_MAX=10
 */

import fs from 'fs';
import { createClient as createLibsqlClient } from '@libsql/client';

const rawDriver = String(process.env.DB_DRIVER || '').trim().toLowerCase();
export const DB_DRIVER = ['postgres', 'postgresql', 'pg'].includes(rawDriver) ? 'postgres' : 'libsql';
export const isPostgres = DB_DRIVER === 'postgres';

// ------------------------------------------------------- Penerjemah SQL ----

/** Pecah SQL menjadi potongan kode & literal ('...' / "...") agar literal tidak ikut diubah. */
function splitLiterals(sql) {
  const parts = [];
  let buf = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'" || ch === '"') {
      if (buf) { parts.push({ code: true, text: buf }); buf = ''; }
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === ch) {
          if (sql[j + 1] === ch) { j += 2; continue; } // '' = kutip ter-escape
          break;
        }
        j++;
      }
      parts.push({ code: false, text: sql.slice(i, j + 1) });
      i = j + 1;
    } else {
      buf += ch;
      i++;
    }
  }
  if (buf) parts.push({ code: true, text: buf });
  return parts;
}

// CURRENT_TIMESTAMP di SQLite = teks UTC 'YYYY-MM-DD HH:MM:SS'. Pertahankan format itu.
const PG_NOW_TEXT = "to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')";

function translateCode(code, isDdl) {
  let s = code;
  // `kolom = ? COLLATE NOCASE` → perbandingan tanpa beda huruf besar/kecil
  s = s.replace(/([\w.]+)\s*=\s*\?\s+COLLATE\s+NOCASE/gi, 'LOWER($1) = LOWER(?)');
  s = s.replace(/\s+COLLATE\s+NOCASE/gi, '');
  // LIKE di SQLite tidak peka huruf besar/kecil
  s = s.replace(/\bLIKE\b/gi, 'ILIKE');
  s = s.replace(/\bCURRENT_TIMESTAMP\b/gi, PG_NOW_TEXT);

  if (isDdl) {
    s = s.replace(/\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b/gi, 'BIGSERIAL PRIMARY KEY');
    s = s.replace(/\bINTEGER\s+PRIMARY\s+KEY\b/gi, 'BIGSERIAL PRIMARY KEY');
    s = s.replace(/\bINTEGER\b/gi, 'BIGINT');      // epoch ms > batas INT 32-bit
    s = s.replace(/\bBOOLEAN\b/gi, 'BIGINT');      // aplikasi memakai 0/1
    s = s.replace(/\bDATETIME\b/gi, 'TEXT');       // nilai tetap string seperti di SQLite
    s = s.replace(/\bREAL\b/gi, 'DOUBLE PRECISION');
    s = s.replace(/\bBLOB\b/gi, 'BYTEA');
    s = s.replace(/\bADD\s+COLUMN\s+(?!IF\s+NOT\s+EXISTS)/gi, 'ADD COLUMN IF NOT EXISTS ');
  }
  return s;
}

/** Terjemahkan satu statement SQL bergaya SQLite ke PostgreSQL. */
export function translateToPostgres(sql) {
  const trimmed = String(sql).trim().replace(/;\s*$/, '');
  const isDdl = /^(CREATE|ALTER)\s+/i.test(trimmed);
  let n = 0;
  let out = splitLiterals(trimmed)
    .map((p) => (p.code ? translateCode(p.text, isDdl).replace(/\?/g, () => `$${++n}`) : p.text))
    .join('');
  // lastInsertRowid: INSERT mengembalikan barisnya
  if (/^INSERT\s/i.test(out) && !/\bRETURNING\b/i.test(out)) out += ' RETURNING *';
  return out;
}

// --------------------------------------------------------- Client PG ----

const pgPools = new Map();

function sslOption() {
  const mode = String(process.env.DATABASE_SSL || 'disable').toLowerCase();
  if (mode === 'disable' || mode === 'false' || mode === 'off') return false;
  if (mode === 'verify' || mode === 'verify-full') {
    const caPath = process.env.DATABASE_SSL_CA || '/etc/ssl/certs/rds-global-bundle.pem';
    return { rejectUnauthorized: true, ca: fs.readFileSync(caPath, 'utf8') };
  }
  return { rejectUnauthorized: false }; // require: terenkripsi, sertifikat tidak diverifikasi
}

async function getPool(connectionString) {
  if (pgPools.has(connectionString)) return pgPools.get(connectionString);
  const promise = (async () => {
    const { default: pg } = await import('pg');
    // BIGINT/COUNT(*) & NUMERIC → number (bawaan pg: string)
    pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
    pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
    const pool = new pg.Pool({
      connectionString,
      ssl: sslOption(),
      max: parseInt(process.env.DATABASE_POOL_MAX, 10) || 10,
      idleTimeoutMillis: 30000,
    });
    pool.on('error', (e) => console.error('[DB] pool error:', e.message));
    return pool;
  })();
  pgPools.set(connectionString, promise);
  return promise;
}

function normalize(stmt, args) {
  if (typeof stmt === 'string') return { sql: stmt, args: args || [] };
  return { sql: stmt.sql, args: stmt.args || [] };
}

const toResult = (res) => ({
  rows: res.rows || [],
  rowsAffected: res.rowCount || 0,
  lastInsertRowid: res.rows?.[0]?.id ?? 0,
});

const runOn = async (conn, stmt, args) => {
  const { sql, args: params } = normalize(stmt, args);
  // Samakan dengan SQLite: ADD COLUMN untuk kolom yang sudah ada → error
  // "duplicate column", sehingga migrasi try/catch di aplikasi tidak mencetak
  // log "Added ... column" palsu setiap server start.
  const add = /^\s*ALTER\s+TABLE\s+"?(\w+)"?\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?/i.exec(sql);
  if (add) {
    const r = await conn.query(
      'SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2',
      [add[1].toLowerCase(), add[2].toLowerCase()]
    );
    if (r.rowCount) throw new Error(`duplicate column name: ${add[2]}`);
  }
  const values = params.map((v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v));
  return toResult(await conn.query(translateToPostgres(sql), values));
};

function createPostgresClient(connectionString) {
  if (!connectionString) throw new Error('DB_DRIVER=postgres tetapi DATABASE_URL kosong');

  const transaction = async (statements) => {
    const pool = await getPool(connectionString);
    const conn = await pool.connect();
    try {
      await conn.query('BEGIN');
      const results = [];
      for (const s of statements) results.push(await runOn(conn, s));
      await conn.query('COMMIT');
      return results;
    } catch (e) {
      try { await conn.query('ROLLBACK'); } catch { /* abaikan */ }
      throw e;
    } finally {
      conn.release();
    }
  };

  return {
    driver: 'postgres',
    execute: async (stmt, args) => runOn(await getPool(connectionString), stmt, args),
    batch: async (statements) => transaction(statements),
    migrate: async (statements) => transaction(statements),
    close: async () => (await getPool(connectionString)).end(),
  };
}

/**
 * Buat client sesuai DB_DRIVER.
 *   libsql   : { url, authToken } (Turso / file:local.db)
 *   postgres : { pgUrl }
 */
export function createDbClient({ url, authToken, pgUrl }) {
  if (isPostgres) return createPostgresClient(pgUrl || process.env.DATABASE_URL);
  const client = createLibsqlClient({ url, authToken });
  client.driver = 'libsql';
  return client;
}

/**
 * Jalankan daftar statement skema. Di Postgres, tabel yang mereferensikan
 * tabel lain (FOREIGN KEY) harus dibuat setelahnya — statement yang gagal
 * diulang beberapa putaran sampai tidak ada kemajuan.
 */
export async function runSchema(client, statements, label = 'DB') {
  let pending = statements;
  let errors = [];
  for (let pass = 0; pass < 5 && pending.length; pass++) {
    const failed = [];
    errors = [];
    for (const stmt of pending) {
      try {
        await client.execute(stmt);
      } catch (e) {
        if (String(e.message || '').includes('already exists')) continue;
        failed.push(stmt);
        errors.push(e.message);
      }
    }
    if (failed.length === pending.length) break; // tidak ada kemajuan
    pending = failed;
  }
  for (const msg of errors) console.error(`[${label}] Schema error:`, msg);
}

/** Menit sejak waktu teks UTC 'YYYY-MM-DD HH:MM:SS' (atau ISO). null bila tidak valid. */
export function minutesSinceUtc(value) {
  if (!value) return null;
  const s = String(value);
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s.replace(' ', 'T') : `${s.replace(' ', 'T')}Z`;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : (Date.now() - t) / 60000;
}
