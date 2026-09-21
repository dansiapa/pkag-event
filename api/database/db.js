import { createClient } from '@libsql/client';

// Turso connection
const client = createClient({
  url: process.env.TURSO_DATABASE_URL || 'libsql://pkag-event-dansiapa.aws-ap-northeast-1.turso.io',
  authToken: process.env.TURSO_AUTH_TOKEN || ''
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
    role TEXT DEFAULT 'officer' CHECK(role IN ('admin', 'officer')),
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
    officer_id INTEGER NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('check_in', 'undo')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
    FOREIGN KEY (officer_id) REFERENCES users(id)
);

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

`;

// Initialize database
export async function initDatabase() {
  const statements = schema
    .replace(/--.*$/gm, '')
    .split(/;[\s]*\n/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
  
  for (const stmt of statements) {
    try {
      await client.execute(stmt);
    } catch (e) {
      if (!e.message.includes('already exists')) {
        console.error('Schema error:', e.message);
      }
    }
  }
  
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
  
  console.log('✅ Database initialized (Turso)');
}

export default dbWrapper;


