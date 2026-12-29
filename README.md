# PKAG Event - Event Registration Platform

Platform registrasi event **gratis** untuk PKAG ASTRA. Memudahkan pengelolaan acara, pendaftaran peserta, dan check-in dengan QR code.

## Features

### Public (Peserta)
- Lihat daftar event yang tersedia
- Registrasi event dengan form sederhana (GRATIS)
- E-Ticket digital dengan QR code
- Mendukung bahasa Indonesia & English
- Dynamic forms untuk survey/feedback

### Admin Panel
- Dashboard statistik event
- Kelola event (CRUD) dengan poster upload
- Kelola pengguna (Admin/Officer/Usher)
- Kelola galeri foto dengan auto-compress
- Dynamic Forms builder (survey, feedback, dll)
- Theme customization
- Pengaturan website (bilingual)
- Export data ke CSV

### Role-based Access Control
| Role | Akses |
|------|-------|
| **Admin** | Full CRUD - kelola semua data |
| **Officer** | View only - lihat data tanpa edit |
| **Usher** | Scanner only - check-in peserta |

### Officer/Usher
- Scan QR code untuk check-in peserta
- Manual check-in dengan kode tiket
- Lihat statistik check-in real-time

## Security Features

- SQL Injection Protection (Parameterized queries)
- XSS Protection (Input sanitization)
- Rate Limiting (Brute force protection)
- Password Security (bcrypt with 12 salt rounds)
- JWT Authentication with token blacklist
- File Upload Security (MIME validation, UUID filenames)
- Input Validation (express-validator)
- HTTP Security Headers (helmet.js)
- Account Lockout (After 5 failed attempts)

## Tech Stack

### Backend
- Node.js + Express.js
- Turso (libSQL) - Cloud SQLite database
- JWT Authentication
- bcrypt.js untuk password hashing
- QRCode generation

### Frontend
- React 18 + Vite
- Tailwind CSS
- Zustand (State Management)
- React Router DOM
- Axios
- html5-qrcode (QR Scanner)
- Inline SVG Icons

### Deployment
- Vercel (Frontend + Serverless API)
- Turso (Database)

## Quick Start

### Prerequisites
- Node.js v18+
- npm atau yarn
- Turso account (free tier)

### Installation

1. Clone repository
```bash
git clone https://github.com/dansiapa/pkag-event.git
cd pkag-event
```

2. Setup Turso database
```bash
turso auth login
turso db create pkag-event
turso db show pkag-event --url  # Copy URL
turso db tokens create pkag-event  # Copy token
```

3. Install dependencies & build
```bash
cd api && npm install
cd ../frontend && npm install && npm run build
```

4. Set environment variables di Vercel atau `.env`

5. Deploy ke Vercel atau jalankan `vercel dev`

## Akun Admin

Tidak ada akun/password default. Buat admin pertama dari folder `api/`:

```bash
cd api
node scripts/create-admin.js <username> "<Nama Lengkap>" [email] [password]
```

Bila password tidak diisi, script membuat password acak dan menampilkannya sekali.
Admin wajib memakai MFA (aplikasi authenticator) saat login pertama.

## Project Structure

```
pkag-event/
├── api/
│   ├── index.js            # API entry point
│   ├── config.js           # Configuration
│   ├── database/
│   │   ├── db.js           # Turso database wrapper
│   │   └── schema.sql      # Database schema
│   ├── middleware/         # Auth, rate limit, upload, validator
│   └── routes/             # API routes
├── frontend/
│   ├── src/
│   │   ├── components/     # Reusable components
│   │   │   └── icons/      # Inline SVG icons
│   │   ├── pages/          # Public, Admin, Officer pages
│   │   ├── hooks/          # Custom hooks
│   │   └── locales/        # i18n (ID/EN)
│   └── dist/               # Built files
├── vercel.json             # Vercel config
└── README.md
```

## API Endpoints

### Public
- `GET /api/events` - List active events
- `GET /api/events/:slug` - Get event detail
- `POST /api/registrations` - Register for event
- `GET /api/registrations/ticket/:code` - Get ticket info
- `GET /api/settings` - Get site settings
- `GET /api/gallery` - Get gallery photos (opsional `?limit=N` untuk pratinjau)
- `POST /api/gallery/upload/init` - Admin: tiket upload foto galeri ke Google Drive
- `POST /api/gallery/upload/complete` - Admin: verifikasi & simpan foto galeri
- `GET /api/forms` - List public forms
- `POST /api/forms/:slug/submit` - Submit form response

### Auth
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `POST /api/auth/refresh` - Refresh token

### Admin (Protected)
- Events, Users, Gallery, Settings CRUD
- `POST /api/forms` - Create form
- `GET /api/forms/:id/responses` - Get responses (+ CSV export)

### Officer/Usher (Protected)
- `POST /api/checkin/:eventId/:code` - Check-in
- `GET /api/checkin/stats/:eventId` - Check-in stats

## Environment Variables

```env
TURSO_DATABASE_URL=libsql://your-db.turso.io
TURSO_AUTH_TOKEN=your-token
JWT_SECRET=your-secret-key
BLOB_READ_WRITE_TOKEN=your-vercel-blob-token
```

## Dynamic Forms

Buat custom forms untuk survey, feedback, polling dengan field types:
- Text, Textarea, Email, Phone, Number, Date
- Select, Radio, Checkbox, Rating (1-5)
- Heading & Paragraph (display only)
- Conditional logic (show/hide based on answer)
- Export responses ke CSV

## License

MIT License - PKAG ASTRA 2026
