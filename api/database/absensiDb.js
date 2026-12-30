/**
 * Koneksi & inisialisasi database modul ABSENSI.
 *
 * TERPISAH dari aplikasi event utama:
 *  - Membuat client sendiri (opsional DB Turso terpisah via env ABSENSI_*).
 *  - Bila env khusus absensi tidak ada, memakai kredensial Turso yang sama
 *    tetapi HANYA mengelola tabel ber-prefix `absensi_` sehingga data
 *    aplikasi event tidak pernah tersentuh.
 *  - Inisialisasi hanya dijalankan saat ada request ke /api/absensi/*.
 */

import { createDbClient, runSchema } from './driver.js';
import { MFA_COLUMNS } from '../utils/mfaColumns.js';
import bcrypt from 'bcryptjs';
import { ABSENSI_SCHEMA } from './absensiSchema.js';
import { wibDateTime, wibStamp } from '../utils/wib.js';

const DEFAULT_TURSO_URL = 'libsql://pkag-event-dansiapa.aws-ap-northeast-1.turso.io';

// Kredensial: utamakan env ABSENSI_* bila suatu saat DB dipisah total.
const client = createDbClient({
  pgUrl: process.env.ABSENSI_DATABASE_URL || process.env.DATABASE_URL,
  url:
    process.env.ABSENSI_TURSO_DATABASE_URL ||
    process.env.TURSO_DATABASE_URL ||
    DEFAULT_TURSO_URL,
  authToken:
    process.env.ABSENSI_TURSO_AUTH_TOKEN ||
    process.env.TURSO_AUTH_TOKEN ||
    '',
});

/** Aturan akun admin absensi (dipakai seed dari env & scripts/create-absensi-admin.js). */
export const ABSENSI_USERNAME_RE = /^[a-zA-Z0-9_]{3,50}$/;
export const isStrongPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128
  && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);

const absensiDb = {
  prepare: (sql) => ({
    run: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return { lastInsertRowid: Number(result.lastInsertRowid) || 0, changes: result.rowsAffected };
      } catch (e) {
        console.error('[ABSENSI] SQL run error:', e.message, sql);
        throw e;
      }
    },
    get: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return result.rows[0] || undefined;
      } catch (e) {
        console.error('[ABSENSI] SQL get error:', e.message, sql);
        throw e;
      }
    },
    all: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return result.rows;
      } catch (e) {
        console.error('[ABSENSI] SQL all error:', e.message, sql);
        throw e;
      }
    },
  }),
  exec: async (sql) => {
    await client.execute(sql);
  },
  execute: async (sql, params = []) => client.execute({ sql, args: params }),
  batch: async (statements) => {
    if (!statements || !statements.length) return [];
    try {
      const results = await client.batch(statements, 'write');
      return results.map((r) => ({
        lastInsertRowid: Number(r.lastInsertRowid) || 0,
        changes: r.rowsAffected,
      }));
    } catch (e) {
      console.error('[ABSENSI] SQL batch error:', e.message);
      throw e;
    }
  },
};

/** Kode unik untuk titik absensi (dipakai sebagai isi barcode lokasi). */
export function generatePointCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `ABS-T-${out}`;
}

/** Kode unik untuk titik konsumsi (isi barcode pengambilan konsumsi). */
export function generateConsumptionCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `ABS-C-${out}`;
}

/** Username otomatis untuk anggota baru. */
export function generateUsername(fullName, suffix = '') {
  const base = String(fullName || 'anggota')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, '.')
    .slice(0, 24) || 'anggota';
  return suffix ? `${base}${suffix}` : base;
}

/** Password acak yang mudah dibaca (dipakai saat import massal). */
export function generatePassword(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

let absensiInitialized = false;
let absensiInitPromise = null;

/**
 * Buat tabel absensi bila belum ada + seed akun admin default.
 * Aman dipanggil berkali-kali (dijalankan sekali per instance server).
 */
export async function initAbsensiDatabase() {
  if (absensiInitialized) return;
  if (absensiInitPromise) return absensiInitPromise;

  absensiInitPromise = (async () => {
    const statements = ABSENSI_SCHEMA
      .replace(/\r\n/g, '\n')   // normalisasi CRLF → LF (file di Windows/editors)
      .replace(/--.*$/gm, '')   // buang komentar SQL
      .split(';')               // pecah per akhir statement
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    await runSchema(client, statements, 'ABSENSI');

    // Migrasi ringan: pastikan kolom baru ada pada deployment lama
    const migrations = [
      'ALTER TABLE absensi_users ADD COLUMN must_change_password INTEGER DEFAULT 0',
      'ALTER TABLE absensi_users ADD COLUMN member_type TEXT',
      'ALTER TABLE absensi_users ADD COLUMN division TEXT',
      'ALTER TABLE absensi_users ADD COLUMN company TEXT',
      'ALTER TABLE absensi_users ADD COLUMN phone TEXT',
      'ALTER TABLE absensi_attendance_forms ADD COLUMN generate_consumption_barcode INTEGER DEFAULT 0',
      'ALTER TABLE absensi_attendance_forms ADD COLUMN consumption_point_id INTEGER',
      'ALTER TABLE absensi_records ADD COLUMN scan_count INTEGER DEFAULT 1',
      'ALTER TABLE absensi_records ADD COLUMN device_info TEXT',
      'ALTER TABLE absensi_points ADD COLUMN valid_from TEXT',
      'ALTER TABLE absensi_points ADD COLUMN valid_until TEXT',
      // Pengetatan sesi: idle 5 menit + logout saat redeploy
      'ALTER TABLE absensi_sessions ADD COLUMN build_id TEXT',
      'ALTER TABLE absensi_consumption_logs ADD COLUMN pax INTEGER DEFAULT 1',
      // Transport pada jawaban form absensi (titik penjemputan & pengantaran)
      'ALTER TABLE absensi_form_responses ADD COLUMN transport INTEGER DEFAULT 0',
      'ALTER TABLE absensi_form_responses ADD COLUMN transport_pickup TEXT',
      'ALTER TABLE absensi_form_responses ADD COLUMN transport_dropoff TEXT',
      // Transport lanjutan: dijemput / diantar pulang / Go Corp + lampiran profil
      'ALTER TABLE absensi_form_responses ADD COLUMN need_pickup INTEGER DEFAULT 0',
      'ALTER TABLE absensi_form_responses ADD COLUMN need_dropoff INTEGER DEFAULT 0',
      'ALTER TABLE absensi_form_responses ADD COLUMN use_gocorp INTEGER DEFAULT 0',
      'ALTER TABLE absensi_form_responses ADD COLUMN gocorp_image TEXT',
      // Waktu penjemputan (HH:MM, WIB)
      'ALTER TABLE absensi_form_responses ADD COLUMN pickup_time TEXT',
      // Link Google Maps titik jemput / antar (opsional)
      'ALTER TABLE absensi_form_responses ADD COLUMN pickup_maps_url TEXT',
      'ALTER TABLE absensi_form_responses ADD COLUMN dropoff_maps_url TEXT',
      // MFA admin (TOTP + kode email cadangan)
      ...MFA_COLUMNS.map(([col, type]) => `ALTER TABLE absensi_users ADD COLUMN ${col} ${type}`),
    ];
    for (const sql of migrations) {
      try { await client.execute(sql); } catch { /* kolom sudah ada */ }
    }

    // Admin absensi pertama (hanya bila belum ada user sama sekali).
    // TIDAK ada username/password bawaan di kode (CWE-798): dibuat dari env
    // ABSENSI_ADMIN_USERNAME + ABSENSI_ADMIN_PASSWORD bila keduanya diisi,
    // atau manual dengan: node scripts/create-absensi-admin.js
    try {
      const existing = await client.execute('SELECT COUNT(*) AS n FROM absensi_users');
      const count = Number(existing.rows?.[0]?.n || 0);
      const username = String(process.env.ABSENSI_ADMIN_USERNAME || '').trim();
      const password = String(process.env.ABSENSI_ADMIN_PASSWORD || '');
      if (!count && (!username || !password)) {
        console.warn('[ABSENSI] Belum ada akun admin absensi. Buat dengan: node scripts/create-absensi-admin.js <username> "<Nama Lengkap>"');
      } else if (!count && (!ABSENSI_USERNAME_RE.test(username) || !isStrongPassword(password))) {
        console.warn('[ABSENSI] ABSENSI_ADMIN_USERNAME / ABSENSI_ADMIN_PASSWORD tidak memenuhi aturan '
          + '(username 3-50 huruf/angka/underscore; password min. 8 karakter, huruf besar, kecil & angka). Admin tidak dibuat.');
      } else if (!count) {
        const hash = await bcrypt.hash(password, 12);
        const now = wibStamp();
        await client.execute({
          sql: `INSERT INTO absensi_users
                (username, password_hash, full_name, email, role, is_active, must_change_password, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'admin', 1, 1, ?, ?)`,
          args: [username, hash, 'Administrator Absensi', null, now.datetime, now.datetime],
        });
        console.log(`[ABSENSI] Admin awal dibuat dari env: ${username} (wajib ganti password)`);
      }
    } catch (e) {
      console.error('[ABSENSI] Seed admin error:', e.message);
    }

    absensiInitialized = true;
    console.log(`[ABSENSI] Database siap (${wibDateTime()} WIB)`);
  })().catch((err) => {
    // Gagal (mis. DB belum terjangkau): izinkan percobaan ulang di request berikutnya.
    absensiInitPromise = null;
    throw err;
  });

  return absensiInitPromise;
}

/** Middleware Express: pastikan tabel absensi siap sebelum route dijalankan. */
export async function ensureAbsensiDb(req, res, next) {
  try {
    await initAbsensiDatabase();
    next();
  } catch (err) {
    console.error('[ABSENSI] DB init error:', err);
    res.status(500).json({ success: false, message: 'Database absensi error', error: err.message });
  }
}

export default absensiDb;
