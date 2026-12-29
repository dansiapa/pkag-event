import { createDbClient, isPostgres, runSchema } from './driver.js';
import { generateTicketCode } from '../utils/qr.js';
import { MFA_COLUMNS } from '../utils/mfaColumns.js';
import { syncAvailableTickets } from '../utils/capacity.js';

// Koneksi DB: Turso/libSQL (bawaan) atau PostgreSQL bila DB_DRIVER=postgres
const client = createDbClient({
  url: process.env.TURSO_DATABASE_URL || 'libsql://pkag-event-dansiapa.aws-ap-northeast-1.turso.io',
  authToken: process.env.TURSO_AUTH_TOKEN || '',
  pgUrl: process.env.DATABASE_URL,
});

// Wrapper to match better-sqlite3 API (synchronous-like but actually async)
const dbWrapper = {
  prepare: (sql) => ({
    run: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return { lastInsertRowid: Number(result.lastInsertRowid) || 0, changes: result.rowsAffected };
      } catch (e) {
        console.error('SQL run error:', e.message, sql);
        throw e;
      }
    },
    get: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return result.rows[0] || undefined;
      } catch (e) {
        console.error('SQL get error:', e.message, sql);
        throw e;
      }
    },
    all: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return result.rows;
      } catch (e) {
        console.error('SQL all error:', e.message, sql);
        throw e;
      }
    }
  }),
  exec: async (sql) => {
    await client.execute(sql);
  },
  execute: async (sql, params = []) => {
    return await client.execute({ sql, args: params });
  },
  // Batch: kirim banyak statement dalam SATU round-trip (transaksi).
  // Dipakai simpan form agar puluhan field tidak dikirim satu-per-satu
  // (penyebab utama "sering gagal saving" karena timeout serverless).
  batch: async (statements) => {
    if (!statements || !statements.length) return [];
    try {
      const results = await client.batch(statements, 'write');
      return results.map(r => ({ lastInsertRowid: Number(r.lastInsertRowid) || 0, changes: r.rowsAffected }));
    } catch (e) {
      console.error('SQL batch error:', e.message);
      throw e;
    }
  }
};

// Schema embedded directly (for Vercel serverless compatibility)
const schema = `
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT,
    role TEXT DEFAULT 'officer' CHECK(role IN ('admin', 'officer', 'usher')),
    is_active INTEGER DEFAULT 1,
    multi_login INTEGER DEFAULT 0,
    login_attempts INTEGER DEFAULT 0,
    locked_until DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_id TEXT,
    value_en TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS gallery (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_id TEXT,
    title_en TEXT,
    description_id TEXT,
    description_en TEXT,
    image_path TEXT NOT NULL,
    display_order INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name_id TEXT NOT NULL,
    name_en TEXT NOT NULL,
    description_id TEXT,
    description_en TEXT,
    event_date DATETIME NOT NULL,
    event_end_date DATETIME,
    location TEXT,
    location_url TEXT,
    poster_path TEXT,
    total_tickets INTEGER DEFAULT 100,
    available_tickets INTEGER DEFAULT 100,
    is_active INTEGER DEFAULT 1,
    registration_open INTEGER DEFAULT 1,
    restrict_email INTEGER DEFAULT 0,
    consumption_enabled INTEGER DEFAULT 1,
    event_concept TEXT,
    natal_anak_enabled INTEGER DEFAULT 0,
    natal_anak_quota INTEGER DEFAULT 0,
    special_link_key TEXT,
    registration_start TEXT,
    registration_end TEXT,
    checkin_open INTEGER DEFAULT 1,
    checkin_until TEXT,
    allow_over_capacity INTEGER DEFAULT 0,
    max_ticket_per_person INTEGER DEFAULT 2,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_code TEXT UNIQUE NOT NULL,
    event_id INTEGER NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    organization TEXT,
    notes TEXT,
    ticket_count INTEGER DEFAULT 1,
    status TEXT DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'cancelled')),
    check_in_status TEXT DEFAULT 'pending' CHECK(check_in_status IN ('pending', 'checked_in')),
    checked_in_at DATETIME,
    checked_in_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (checked_in_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS checkin_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    registration_id INTEGER NOT NULL,
    ticket_id INTEGER,
    officer_id INTEGER NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('check_in', 'undo')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
    FOREIGN KEY (officer_id) REFERENCES users(id)
);

-- Satu baris per TIKET (bukan per pendaftaran). Satu pendaftaran dgn 4 tiket
-- menghasilkan 4 baris di sini, masing-masing punya kode + barcode sendiri
-- sehingga bisa di-check-in secara independen.
CREATE TABLE IF NOT EXISTS event_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    registration_id INTEGER NOT NULL,
    event_id INTEGER NOT NULL,
    ticket_code TEXT UNIQUE NOT NULL,
    ticket_no INTEGER NOT NULL DEFAULT 1,
    status TEXT DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'cancelled')),
    check_in_status TEXT DEFAULT 'pending' CHECK(check_in_status IN ('pending', 'checked_in')),
    checked_in_at DATETIME,
    checked_in_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

-- Master daftar prefix email yang diizinkan (dipakai event yang mengaktifkan
-- pembatasan prefix). Prefix disimpan TANPA '@' agar pencocokan fleksibel.
CREATE TABLE IF NOT EXISTS email_prefixes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    prefix TEXT UNIQUE NOT NULL COLLATE NOCASE,
    label TEXT,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ============ KONSUMSI ============
-- Satu "sesi konsumsi" = satu momen penyajian (makan siang, coffee break, dll).
-- Setiap sesi punya daftar barcode-nya sendiri.
CREATE TABLE IF NOT EXISTS consumption_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed')),
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

-- Barcode yang DIDAFTARKAN admin ke list konsumsi. Satu barcode per sesi
-- (UNIQUE) — jadi barcode sama boleh dipakai lagi di sesi berbeda
-- (mis. makan siang & snack sore), tapi hanya SEKALI per sesi.
CREATE TABLE IF NOT EXISTS consumption_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    event_id INTEGER NOT NULL,
    ticket_id INTEGER,
    ticket_code TEXT NOT NULL,
    attendee_name TEXT,
    status TEXT NOT NULL DEFAULT 'ready' CHECK(status IN ('ready', 'consumed')),
    consumed_at DATETIME,
    consumed_by INTEGER,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES consumption_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    UNIQUE(session_id, ticket_code)
);

CREATE INDEX IF NOT EXISTS idx_consumption_sessions_event ON consumption_sessions(event_id);
CREATE INDEX IF NOT EXISTS idx_consumption_entries_session ON consumption_entries(session_id);
CREATE INDEX IF NOT EXISTS idx_consumption_entries_status ON consumption_entries(status);

CREATE TABLE IF NOT EXISTS forms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title_id TEXT NOT NULL,
    title_en TEXT NOT NULL,
    description_id TEXT,
    description_en TEXT,
    success_message_id TEXT,
    success_message_en TEXT,
    is_active INTEGER DEFAULT 1,
    is_public INTEGER DEFAULT 1,
    allow_multiple INTEGER DEFAULT 0,
    start_date DATETIME,
    end_date DATETIME,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS form_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id INTEGER NOT NULL,
    field_type TEXT NOT NULL,
    label_id TEXT NOT NULL,
    label_en TEXT NOT NULL,
    placeholder_id TEXT,
    placeholder_en TEXT,
    help_text_id TEXT,
    help_text_en TEXT,
    options TEXT,
    is_required INTEGER DEFAULT 0,
    validation_rules TEXT,
    display_order INTEGER DEFAULT 0,
    condition_field_id INTEGER,
    condition_operator TEXT,
    condition_value TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS form_responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id INTEGER NOT NULL,
    respondent_email TEXT,
    respondent_name TEXT,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS form_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    response_id INTEGER NOT NULL,
    field_id INTEGER NOT NULL,
    answer_text TEXT,
    answer_file TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (response_id) REFERENCES form_responses(id) ON DELETE CASCADE,
    FOREIGN KEY (field_id) REFERENCES form_fields(id) ON DELETE CASCADE
);

-- Sesi login (kontrol multi-login per pengguna)
-- multi_login = 0 -> login baru menghapus sesi lama; 1 -> boleh banyak perangkat
CREATE TABLE IF NOT EXISTS user_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    session_id TEXT NOT NULL UNIQUE,
    token_hash TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_hash ON user_sessions(token_hash);

CREATE INDEX IF NOT EXISTS idx_event_tickets_registration ON event_tickets(registration_id);
CREATE INDEX IF NOT EXISTS idx_event_tickets_event ON event_tickets(event_id);
CREATE INDEX IF NOT EXISTS idx_checkin_logs_ticket ON checkin_logs(ticket_id);

-- Aset tampilan website (font & gambar unggahan admin). Disimpan base64 di DB
-- supaya tidak bergantung pada penyimpanan file (Vercel/AWS sama).
CREATE TABLE IF NOT EXISTS site_assets (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    filename TEXT,
    mime TEXT NOT NULL,
    size INTEGER DEFAULT 0,
    data TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

`;

// Initialize database
export async function initDatabase() {
  const statements = schema
    .replace(/--.*$/gm, '')
    .split(/;[\s]*\n/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
  
  await runSchema(client, statements, 'DB');
  
  // Migration: Add ticket_count column if not exists
  try {
    await client.execute('ALTER TABLE registrations ADD COLUMN ticket_count INTEGER DEFAULT 1');
    console.log('✅ Added ticket_count column');
  } catch (e) {
    // Column already exists - ignore
  }
  
  // Migration: kolom multi_login pada users (kontrol boleh login banyak perangkat)
  try {
    await client.execute('ALTER TABLE users ADD COLUMN multi_login INTEGER DEFAULT 0');
    console.log('✅ Added multi_login column');
  } catch (e) {
    // Column already exists - ignore
  }
  
  // Migration: kolom validation_rules pada form_fields (aturan field upload)
  try {
    await client.execute('ALTER TABLE form_fields ADD COLUMN validation_rules TEXT');
    console.log('✅ Added validation_rules column');
  } catch (e) {
    // Column already exists - ignore
  }

  // ---- Pembatasan prefix email + maks tiket dinamis per event ----
  try {
    await client.execute('ALTER TABLE events ADD COLUMN restrict_email INTEGER DEFAULT 0');
    console.log('✅ Added events.restrict_email column');
  } catch (e) { /* sudah ada */ }

  try {
    await client.execute('ALTER TABLE events ADD COLUMN max_ticket_per_person INTEGER DEFAULT 2');
    console.log('✅ Added events.max_ticket_per_person column');
  } catch (e) { /* sudah ada */ }

  // ---- Tiket per-orang: check-in dicatat per tiket, bukan per pendaftaran ----
  try {
    await client.execute('ALTER TABLE checkin_logs ADD COLUMN ticket_id INTEGER');
    console.log('✅ Added checkin_logs.ticket_id column');
  } catch (e) { /* sudah ada */ }

  // ---- Event Internal Astra + tipe peserta (karyawan / pekerja gedung) ----
  try {
    await client.execute('ALTER TABLE events ADD COLUMN internal_astra INTEGER DEFAULT 0');
    console.log('✅ Added events.internal_astra column');
  } catch (e) { /* sudah ada */ }

  try {
    await client.execute('ALTER TABLE registrations ADD COLUMN attendee_type TEXT');
    console.log('✅ Added registrations.attendee_type column');
  } catch (e) { /* sudah ada */ }

  // ---- Scan konsumsi bisa diaktifkan/nonaktifkan per event ----
  // DEFAULT 1: event lama tetap bisa scan konsumsi seperti sebelumnya.
  try {
    await client.execute('ALTER TABLE events ADD COLUMN consumption_enabled INTEGER DEFAULT 1');
    console.log('✅ Added events.consumption_enabled column');
  } catch (e) { /* sudah ada */ }

  // ---- Konsep event (mis. "Natal Astra") + opsi Natal Anak ----
  try {
    await client.execute('ALTER TABLE events ADD COLUMN event_concept TEXT');
    console.log('✅ Added events.event_concept column');
  } catch (e) { /* sudah ada */ }
  try {
    await client.execute('ALTER TABLE events ADD COLUMN natal_anak_enabled INTEGER DEFAULT 0');
    console.log('✅ Added events.natal_anak_enabled column');
  } catch (e) { /* sudah ada */ }

  // ---- Data per peserta pada tiket (registrasi Natal: 1 QR, banyak orang) ----
  // Satu baris event_tickets = satu orang, lengkap dengan status check-in sendiri.
  for (const [col, type] of [
    ['attendee_name', 'TEXT'],     // nama peserta pemilik tiket
    ['category', 'TEXT'],          // dewasa | anak | pendamping
    ['relation', 'TEXT'],          // hubungan dengan karyawan
    ['age', 'INTEGER'],
    ['gender', 'TEXT'],            // L | P
    ['details', 'TEXT'],           // JSON: nama panggilan, alergi, dll.
  ]) {
    try {
      await client.execute(`ALTER TABLE event_tickets ADD COLUMN ${col} ${type}`);
      console.log(`✅ Added event_tickets.${col} column`);
    } catch (e) { /* sudah ada */ }
  }
  // ---- Kuota Natal Anak + link registrasi khusus (tanpa batasan prefix email) ----
  try {
    await client.execute('ALTER TABLE events ADD COLUMN natal_anak_quota INTEGER DEFAULT 0');
    console.log('✅ Added events.natal_anak_quota column');
  } catch (e) { /* sudah ada */ }
  try {
    await client.execute('ALTER TABLE events ADD COLUMN special_link_key TEXT');
    console.log('✅ Added events.special_link_key column');
  } catch (e) { /* sudah ada */ }
  // ---- Periode registrasi (ISO UTC; NULL = tanpa batas) & kontrol admin:
  //      buka/tutup check-in, izinkan melebihi kapasitas ----
  for (const [col, type] of [
    ['registration_start', 'TEXT'],
    ['registration_end', 'TEXT'],
    ['checkin_open', 'INTEGER DEFAULT 1'],
    ['checkin_until', 'TEXT'],
    ['allow_over_capacity', 'INTEGER DEFAULT 0'],
  ]) {
    try {
      await client.execute(`ALTER TABLE events ADD COLUMN ${col} ${type}`);
      console.log(`✅ Added events.${col} column`);
    } catch (e) { /* sudah ada */ }
  }
  try {
    await client.execute('ALTER TABLE registrations ADD COLUMN division TEXT');
    console.log('✅ Added registrations.division column');
  } catch (e) { /* sudah ada */ }

  // ---- Status pengiriman email tiket (untuk kirim ulang dari admin) ----
  // email_status: 'sent' | 'failed' | 'skipped' (mailer belum dikonfigurasi);
  // NULL = pendaftaran lama sebelum status dicatat.
  for (const [col, type] of [
    ['email_status', 'TEXT'],
    ['email_error', 'TEXT'],
    ['email_attempts', 'INTEGER DEFAULT 0'],
    ['email_sent_at', 'DATETIME'],
    ['email_last_attempt_at', 'DATETIME'],
  ]) {
    try {
      await client.execute(`ALTER TABLE registrations ADD COLUMN ${col} ${type}`);
      console.log(`✅ Added registrations.${col} column`);
    } catch (e) { /* sudah ada */ }
  }

  // ---- Sesi: build_id untuk logout paksa saat redeploy ----
  try {
    await client.execute('ALTER TABLE user_sessions ADD COLUMN build_id TEXT');
    console.log('✅ Added user_sessions.build_id column');
  } catch (e) { /* sudah ada */ }

  await migrateUsersRoleUsher();

  // ---- MFA admin (TOTP + kode email cadangan) ----
  // Dijalankan SETELAH migrateUsersRoleUsher karena migrasi itu membangun
  // ulang tabel users hanya dengan kolom lama.
  for (const [col, type] of MFA_COLUMNS) {
    try {
      await client.execute(`ALTER TABLE users ADD COLUMN ${col} ${type}`);
      console.log(`✅ Added users.${col} column`);
    } catch (e) { /* sudah ada */ }
  }

  await backfillEventTickets();

  // Samakan available_tickets dengan tiket yang benar-benar terdaftar
  // (sebelumnya bisa melenceng saat kapasitas diedit / pendamping dihitung umum).
  try {
    await syncAvailableTickets(dbWrapper);
  } catch (e) {
    console.error('Sync available_tickets gagal:', e.message);
  }

  console.log(`✅ Database initialized (${client.driver === 'postgres' ? 'PostgreSQL' : 'Turso/libSQL'})`);
}

/**
 * Migrasi: izinkan role 'usher' pada tabel users.
 *
 * Tabel lama dibuat dengan CHECK(role IN ('admin','officer')). SQLite tidak bisa
 * mengubah CHECK, jadi tabel dibangun ulang (data & id dipertahankan).
 * `client.migrate` menjalankan semuanya dalam satu transaksi dengan
 * foreign_keys=off, sehingga referensi ke users(id) tidak terhapus/terganggu.
 * Idempoten: dilewati bila definisi tabel sudah memuat 'usher'.
 */
async function migrateUsersRoleUsher() {
  // Khusus SQLite (sqlite_master). Di Postgres tabel dibuat langsung dengan role 'usher'.
  if (isPostgres) return;
  try {
    const r = await client.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'");
    const ddl = String(r.rows?.[0]?.sql || '');
    if (!ddl || ddl.includes("'usher'")) return;

    const cols = 'id, username, password_hash, full_name, email, role, is_active, multi_login, login_attempts, locked_until, created_at, updated_at';
    await client.migrate([
      `CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT UNIQUE NOT NULL COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          full_name TEXT NOT NULL,
          email TEXT,
          role TEXT DEFAULT 'officer' CHECK(role IN ('admin', 'officer', 'usher')),
          is_active INTEGER DEFAULT 1,
          multi_login INTEGER DEFAULT 0,
          login_attempts INTEGER DEFAULT 0,
          locked_until DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `INSERT INTO users_new (${cols}) SELECT ${cols} FROM users`,
      'DROP TABLE users',
      'ALTER TABLE users_new RENAME TO users',
    ]);
    console.log("✅ Migrated users.role to allow 'usher'");
  } catch (e) {
    console.error('Migrate users role usher error:', e.message);
  }
}

/**
 * Backfill: pastikan setiap pendaftaran lama punya baris `event_tickets`.
 *
 * SEBELUMNYA 1 pendaftaran = 1 kode tiket (walau ticket_count = 2), jadi tidak
 * ada data per-tiket. Hasilnya:
 *   - tiket_no 1 memakai `registrations.ticket_code` (link /ticket/:code lama
 *     tetap hidup),
 *   - tiket 2..N mendapat kode baru,
 *   - pendaftaran yang sudah `checked_in` → tiket 1 ditandai checked_in
 *     (mengikuti semantik lama: satu baris = satu status), sisanya pending.
 *
 * Idempoten: pendaftaran yang sudah punya tiket dilewati.
 */
async function backfillEventTickets() {
  try {
    const missing = await client.execute(`
      SELECT r.id, r.event_id, r.ticket_code, r.ticket_count,
             r.check_in_status, r.checked_in_at, r.checked_in_by, r.status
      FROM registrations r
      LEFT JOIN event_tickets t ON t.registration_id = r.id
      WHERE t.id IS NULL
    `);
    const rows = missing.rows || [];
    if (!rows.length) return;

    let created = 0;
    for (const r of rows) {
      const total = Math.min(Math.max(Number(r.ticket_count) || 1, 1), 50);
      const stmts = [];
      for (let n = 1; n <= total; n++) {
        // Tiket 1 mewarisi kode lama; sisanya kode baru (dijamin unik).
        let code = n === 1 ? r.ticket_code : generateTicketCode();
        while (await ticketCodeExists(code)) code = generateTicketCode();
        // Warisi status check-in lama ke tiket 1 saja.
        const checked = n === 1 && r.check_in_status === 'checked_in';
        stmts.push({
          sql: `INSERT INTO event_tickets (registration_id, event_id, ticket_code, ticket_no, status, check_in_status, checked_in_at, checked_in_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [r.id, r.event_id, code, n,
            r.status === 'cancelled' ? 'cancelled' : 'confirmed',
            checked ? 'checked_in' : 'pending',
            checked ? (r.checked_in_at || null) : null,
            checked ? (r.checked_in_by || null) : null],
        });
      }
      await client.batch(stmts, 'write');
      created++;
    }
    console.log(`✅ Backfilled event_tickets for ${created} registration(s)`);
  } catch (e) {
    // JANGAN gagalkan init — fitur lama tetap harus jalan walau backfill error.
    console.error('Backfill event_tickets error:', e.message);
  }
}

/** Cek apakah kode tiket sudah dipakai (dipakai backfill agar kode unik). */
async function ticketCodeExists(code) {
  try {
    const r = await client.execute('SELECT id FROM event_tickets WHERE ticket_code = ?', [code]);
    return Boolean(r.rows?.length);
  } catch {
    return false;
  }
}

export default dbWrapper;


