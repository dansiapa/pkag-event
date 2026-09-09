-- PKAG Event Database Schema (Secure)
-- ====================================

-- Users (Admin & Officers)
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT,
    role TEXT DEFAULT 'officer' CHECK(role IN ('admin', 'officer')),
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
    officer_id INTEGER NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('check_in', 'undo')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
    FOREIGN KEY (officer_id) REFERENCES users(id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_events_slug ON events(slug);
CREATE INDEX IF NOT EXISTS idx_registrations_ticket_code ON registrations(ticket_code);
CREATE INDEX IF NOT EXISTS idx_registrations_event ON registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_registrations_email ON registrations(email);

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
