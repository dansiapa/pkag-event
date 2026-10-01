/**
 * Skema database modul ABSENSI (TERPISAH dari aplikasi event utama).
 *
 * Prinsip isolasi:
 *  - Semua tabel memakai prefix `absensi_` sehingga tidak pernah menyentuh
 *    tabel aplikasi event (users, events, registrations, forms, dst).
 *  - Inisialisasi dijalankan HANYA untuk request ke /api/absensi/*.
 *  - Tidak ada foreign key yang menunjuk ke tabel aplikasi utama.
 *
 * Waktu: kolom waktu disimpan LANGSUNG sebagai WIB (GMT+7) dalam bentuk teks
 * 'YYYY-MM-DD HH:mm:ss' — diisi dari kode (api/utils/wib.js), BUKAN
 * CURRENT_TIMESTAMP (yang selalu UTC).
 */

export const ABSENSI_SCHEMA = `
-- Pengguna aplikasi absensi (admin, koordinator, anggota)
CREATE TABLE IF NOT EXISTS absensi_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    role TEXT NOT NULL DEFAULT 'anggota',
    member_type TEXT,
    division TEXT,
    company TEXT,
    is_active INTEGER DEFAULT 1,
    multi_login INTEGER DEFAULT 0,
    login_attempts INTEGER DEFAULT 0,
    locked_until TEXT,
    must_change_password INTEGER DEFAULT 0,
    created_by INTEGER,
    created_at TEXT,
    updated_at TEXT,
    UNIQUE(email)
);

-- Titik absensi (barcode lokasi yang dibentuk admin)
CREATE TABLE IF NOT EXISTS absensi_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    location TEXT,
    point_type TEXT DEFAULT 'checkin',
    scan_mode TEXT DEFAULT 'single',
    valid_from TEXT,
    valid_until TEXT,
    is_active INTEGER DEFAULT 1,
    display_order INTEGER DEFAULT 0,
    created_by INTEGER,
    created_at TEXT,
    updated_at TEXT
);

-- Record kehadiran (otomatis terisi saat anggota scan barcode lokasi)
CREATE TABLE IF NOT EXISTS absensi_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    point_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    method TEXT DEFAULT 'scan',
    recorded_by INTEGER,
    scan_count INTEGER DEFAULT 1,
    scanned_at TEXT,
    scan_date TEXT,
    scanned_at_display TEXT,
    tz_label TEXT,
    device_info TEXT,
    created_at TEXT,
    UNIQUE(point_id, user_id)
);

-- Riwayat scan mode multi (titik yang boleh di-scan berulang)
CREATE TABLE IF NOT EXISTS absensi_scan_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    point_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    method TEXT DEFAULT 'scan',
    recorded_by INTEGER,
    scanned_at TEXT,
    scan_date TEXT,
    scanned_at_display TEXT,
    created_at TEXT
);

-- Audit mutasi absensi (scan / manual / undo)
CREATE TABLE IF NOT EXISTS absensi_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    point_id INTEGER,
    action TEXT NOT NULL,
    actor_id INTEGER,
    note TEXT,
    created_at TEXT,
    created_at_display TEXT
);

-- Sesi login panitia/anggota absensi (terpisah dari user_sessions aplikasi event)
CREATE TABLE IF NOT EXISTS absensi_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    session_id TEXT NOT NULL UNIQUE,
    token_hash TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT,
    created_at TEXT,
    last_seen_at TEXT,
    expires_at TEXT
);

-- Pengaturan modul absensi (key-value sederhana)
CREATE TABLE IF NOT EXISTS absensi_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_absensi_users_username ON absensi_users(username);
CREATE INDEX IF NOT EXISTS idx_absensi_users_role ON absensi_users(role);
CREATE INDEX IF NOT EXISTS idx_absensi_points_code ON absensi_points(code);
CREATE INDEX IF NOT EXISTS idx_absensi_records_point ON absensi_records(point_id);
CREATE INDEX IF NOT EXISTS idx_absensi_records_user ON absensi_records(user_id);
CREATE INDEX IF NOT EXISTS idx_absensi_records_date ON absensi_records(scan_date);
CREATE INDEX IF NOT EXISTS idx_absensi_scanlogs_point ON absensi_scan_logs(point_id);
CREATE INDEX IF NOT EXISTS idx_absensi_scanlogs_date ON absensi_scan_logs(scan_date);
CREATE INDEX IF NOT EXISTS idx_absensi_sessions_sid ON absensi_sessions(session_id);
`;

// Role yang valid pada modul absensi
export const ABSENSI_ROLES = ['admin', 'koordinator', 'anggota'];
// Jenis anggota: Talent, Panitia & Talent, Panitia
export const MEMBER_TYPES = ['talent', 'panitia_talent', 'panitia'];
// Mode scan titik absensi
export const SCAN_MODES = ['single', 'multi'];
// Jenis titik absensi
export const POINT_TYPES = ['checkin', 'checkout', 'session', 'general'];

export default ABSENSI_SCHEMA;
