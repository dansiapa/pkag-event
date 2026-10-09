-- PKAG Event Database Schema (Secure)
-- ====================================

-- Users (Admin, Officers & Ushers)
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT,
    role TEXT DEFAULT 'officer' CHECK(role IN ('admin', 'officer', 'usher')),
    is_active INTEGER DEFAULT 1,
    login_attempts INTEGER DEFAULT 0,
    locked_until DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Site Settings
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_id TEXT,
    value_en TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Gallery Photos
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

-- Events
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
    max_ticket_per_person INTEGER DEFAULT 2,
    internal_astra INTEGER DEFAULT 0,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id)
);

-- Registrations
CREATE TABLE IF NOT EXISTS registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_code TEXT UNIQUE NOT NULL,
    event_id INTEGER NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    organization TEXT,
    notes TEXT,
    attendee_type TEXT,
    ticket_count INTEGER DEFAULT 1,
    status TEXT DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'cancelled')),
    check_in_status TEXT DEFAULT 'pending' CHECK(check_in_status IN ('pending', 'checked_in')),
    checked_in_at DATETIME,
    checked_in_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (checked_in_by) REFERENCES users(id)
);

-- Check-in Logs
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

-- Satu baris per TIKET (bukan per pendaftaran)
CREATE TABLE IF NOT EXISTS event_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    registration_id INTEGER NOT NULL,
    event_id INTEGER NOT NULL,
    ticket_code TEXT UNIQUE NOT NULL,
    ticket_no INTEGER DEFAULT 1,
    status TEXT DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'cancelled')),
    check_in_status TEXT DEFAULT 'pending' CHECK(check_in_status IN ('pending', 'checked_in')),
    checked_in_at DATETIME,
    checked_in_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

-- Master daftar prefix email yang diizinkan
CREATE TABLE IF NOT EXISTS email_prefixes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    prefix TEXT UNIQUE NOT NULL COLLATE NOCASE,
    label TEXT,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ============ KONSUMSI ============
-- Satu "sesi konsumsi" = satu momen penyajian (makan siang, coffee break, dll).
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

-- Barcode yang didaftarkan admin ke list konsumsi (satu per sesi).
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

-- Dynamic Forms
CREATE TABLE IF NOT EXISTS forms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title_id TEXT NOT NULL,
    title_en TEXT NOT NULL,
    description_id TEXT,
    description_en TEXT,
    success_message_id TEXT DEFAULT 'Terima kasih! Form berhasil dikirim.',
    success_message_en TEXT DEFAULT 'Thank you! Form submitted successfully.',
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

-- Form Fields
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

-- Form Responses
CREATE TABLE IF NOT EXISTS form_responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id INTEGER NOT NULL,
    respondent_email TEXT,
    respondent_name TEXT,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE
);

-- Form Answers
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

-- Indexes
CREATE INDEX IF NOT EXISTS idx_events_slug ON events(slug);
CREATE INDEX IF NOT EXISTS idx_registrations_ticket_code ON registrations(ticket_code);
CREATE INDEX IF NOT EXISTS idx_registrations_event ON registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_registrations_email ON registrations(email);
CREATE INDEX IF NOT EXISTS idx_forms_slug ON forms(slug);
CREATE INDEX IF NOT EXISTS idx_form_fields_form ON form_fields(form_id);
CREATE INDEX IF NOT EXISTS idx_form_responses_form ON form_responses(form_id);
CREATE INDEX IF NOT EXISTS idx_event_tickets_registration ON event_tickets(registration_id);
CREATE INDEX IF NOT EXISTS idx_event_tickets_event ON event_tickets(event_id);
CREATE INDEX IF NOT EXISTS idx_checkin_logs_ticket ON checkin_logs(ticket_id);
CREATE INDEX IF NOT EXISTS idx_consumption_sessions_event ON consumption_sessions(event_id);
CREATE INDEX IF NOT EXISTS idx_consumption_entries_session ON consumption_entries(session_id);
CREATE INDEX IF NOT EXISTS idx_consumption_entries_status ON consumption_entries(status);

-- Default admin (password: Pkag2026Astra)
INSERT OR IGNORE INTO users (username, password_hash, full_name, email, role) 
VALUES ('adminpkag', '$2a$12$fDeaWILJzRH6eLK5TONajuAC8TqqvAshR/6b4IbECeOwObXyhxNka', 'Administrator PKAG', 'pkag@astra.co.id', 'admin');

-- Default settings
INSERT OR IGNORE INTO settings (key, value_id, value_en) VALUES 
('site_name', 'PKAG Event', 'PKAG Event'),
('hero_title', 'Selamat Datang', 'Welcome'),
('hero_subtitle', 'Platform registrasi event terbaik', 'Best event registration platform'),
('about_title', 'Tentang Kami', 'About Us'),
('about_description', 'PKAG Event adalah platform registrasi event.', 'PKAG Event is an event registration platform.');
