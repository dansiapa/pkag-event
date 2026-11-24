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
-- Pengguna aplikasi absensi (admin, anggota)
CREATE TABLE IF NOT EXISTS absensi_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    role TEXT NOT NULL DEFAULT 'anggota' CHECK(role IN ('admin', 'anggota')),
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
    expires_at TEXT,
    -- ID build/deploy saat sesi dibuat; bila build server berubah (redeploy),
    -- sesi lama otomatis dianggap mati -> logout saat redeploy.
    build_id TEXT
);

-- Pengaturan modul absensi (key-value sederhana)
CREATE TABLE IF NOT EXISTS absensi_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT
);

-- Form absensi (dibuat admin): judul + jadwal, status buka/tutup.
-- Satu form absensi = satu agenda/pertemuan yang kehadirannya dikonfirmasi anggota.
-- generate_consumption_barcode = 1 berarti saat form dibuat sistem LANGSUNG
-- membuat 1 titik konsumsi (barcode) dan menautkannya ke form via
-- consumption_point_id — sehingga peserta yang konfirmasi 'hadir' tinggal
-- scan barcode tersebut pada hari H tanpa admin perlu membuat titik lagi.
CREATE TABLE IF NOT EXISTS absensi_attendance_forms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    -- Jendela pengisian (WIB, 'YYYY-MM-DD HH:mm:ss')
    open_at TEXT,
    close_at TEXT,
    is_active INTEGER DEFAULT 1,
    generate_consumption_barcode INTEGER DEFAULT 0,
    -- Titik konsumsi yang dibuat otomatis & terhubung ke form ini (nullable)
    consumption_point_id INTEGER,
    created_by INTEGER,
    created_at TEXT,
    updated_at TEXT
);

-- Indeks lookup form dari titik konsumsi (dipakai saat scan agar status
-- kehadiran dievaluasi terhadap form yang MENYIMPAN barcode tersebut).
CREATE INDEX IF NOT EXISTS idx_absensi_att_forms_point
    ON absensi_attendance_forms(consumption_point_id);

-- Jawaban form absensi per anggota (1 baris per user per form; bisa di-reset admin).
CREATE TABLE IF NOT EXISTS absensi_form_responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    -- Status kehadiran: 'hadir' | 'tidak_hadir'
    attendance_status TEXT NOT NULL,
    note TEXT,
    -- Transport (opsional): diisi anggota bila mengaktifkan toggle transport
    transport INTEGER DEFAULT 0,
    -- Butuh dijemput → isi titik penjemputan
    need_pickup INTEGER DEFAULT 0,
    transport_pickup TEXT,
    -- Waktu penjemputan (HH:MM, WIB)
    pickup_time TEXT,
    pickup_maps_url TEXT,
    -- Butuh diantar pulang → isi titik pengantaran
    need_dropoff INTEGER DEFAULT 0,
    transport_dropoff TEXT,
    dropoff_maps_url TEXT,
    -- Go Corp → lampirkan profil gojek (gambar, disimpan sebagai data URL base64)
    use_gocorp INTEGER DEFAULT 0,
    gocorp_image TEXT,
    submitted_at TEXT,
    updated_at TEXT,
    UNIQUE(form_id, user_id)
);

-- Titik konsumsi (barcode unik yang di-generate admin, dipindai anggota).
-- Satu titik = satu sesi pengambilan (mis. "Konsumsi Siang").
CREATE TABLE IF NOT EXISTS absensi_consumption_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    is_active INTEGER DEFAULT 1,
    created_by INTEGER,
    created_at TEXT,
    updated_at TEXT
);

-- Izin khusus konsumsi (pengecualian ketat): user yang TIDAK hadir tapi
-- diizinkan admin/koordinator untuk tetap scan barcode konsumsi di titik
-- tertentu. Tanpa baris izin ini, scan konsumsi WAJIB status 'hadir'.
CREATE TABLE IF NOT EXISTS absensi_consumption_allowances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    point_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    note TEXT,
    created_by INTEGER,
    created_at TEXT,
    UNIQUE(point_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_absensi_consum_allow_point ON absensi_consumption_allowances(point_id);
CREATE INDEX IF NOT EXISTS idx_absensi_consum_allow_user ON absensi_consumption_allowances(user_id);

-- Riwayat pengambilan konsumsi (hasil scan barcode titik konsumsi).
CREATE TABLE IF NOT EXISTS absensi_consumption_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    point_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    -- Jumlah pax konsumsi yang diambil (default 1)
    pax INTEGER DEFAULT 1,
    -- 'scan' (swalayan) atau 'manual' (diinput admin)
    method TEXT DEFAULT 'scan',
    --Snapshot status kehadiran saat pengambilan (audit)
    attendance_status TEXT,
    recorded_by INTEGER,
    scanned_at TEXT,
    scan_date TEXT,
    scanned_at_display TEXT,
    note TEXT,
    created_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_absensi_att_forms_active ON absensi_attendance_forms(is_active);
CREATE INDEX IF NOT EXISTS idx_absensi_form_resp_form ON absensi_form_responses(form_id);
CREATE INDEX IF NOT EXISTS idx_absensi_form_resp_user ON absensi_form_responses(user_id);
CREATE INDEX IF NOT EXISTS idx_absensi_consum_code ON absensi_consumption_points(code);
CREATE INDEX IF NOT EXISTS idx_absensi_consum_logs_point ON absensi_consumption_logs(point_id);
CREATE INDEX IF NOT EXISTS idx_absensi_consum_logs_user ON absensi_consumption_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_absensi_consum_logs_date ON absensi_consumption_logs(scan_date);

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

// Role yang valid pada modul absensi (hanya admin dan anggota)
export const ABSENSI_ROLES = ['admin', 'anggota'];
// Jenis anggota: Talent, Panitia & Talent, Panitia
export const MEMBER_TYPES = ['talent', 'panitia_talent', 'panitia'];
// Mode scan titik absensi
export const SCAN_MODES = ['single', 'multi'];
// Jenis titik absensi
export const POINT_TYPES = ['checkin', 'checkout', 'session', 'general'];

export default ABSENSI_SCHEMA;
