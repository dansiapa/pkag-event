# PKAG Event - Event Registration Platform

Platform registrasi event **gratis** untuk PKAG ASTRA. Memudahkan pengelolaan acara, pendaftaran peserta, dan check-in dengan QR code.

## 🎯 Features

### Public (Peserta)
- 🎫 Lihat daftar event yang tersedia
- 📝 Registrasi event dengan form sederhana (GRATIS)
- 📱 E-Ticket digital dengan QR code
- 🌐 Mendukung bahasa Indonesia & English

### Admin
- 📊 Dashboard statistik event
- 📅 Kelola event (CRUD)
- 👥 Kelola pengguna/officer
- 🖼️ Kelola galeri foto
- ⚙️ Pengaturan website

### Officer
- 📷 Scan QR code untuk check-in peserta
- ✅ Manual check-in dengan kode tiket
- 📈 Lihat statistik check-in real-time

## 🔐 Security Features

- SQL Injection Protection (Parameterized queries)
- XSS Protection (Input sanitization)
- Rate Limiting (Brute force protection)
- Password Security (bcrypt with 12 salt rounds)
- JWT Authentication with token blacklist
- File Upload Security (MIME validation, UUID filenames)
- Input Validation (express-validator)
- HTTP Security Headers (helmet.js)
- Account Lockout (After 5 failed attempts)

## 🏗 Tech Stack

### Backend
- Node.js + Express.js
- SQL.js (SQLite in-memory dengan persistence)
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
- Lucide React (Icons)

## 🚀 Quick Start

### Prerequisites
- Node.js v18+
- npm atau yarn

### Installation

1. Clone repository
```bash
git clone https://github.com/dansiapa/pkag-event.git
cd pkag-event
```

2. Install dependencies
```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

3. Build frontend
```bash
cd frontend
npm run build
```

4. Start server
```bash
cd backend
node app.js
```

5. Akses aplikasi di `http://localhost:3001`

## 🔑 Default Login

- **Username:** `adminpkag`
- **Password:** `Pkag2026Astra`

## 📁 Project Structure

```
pkag-event/
├── backend/
│   ├── app.js              # Entry point
│   ├── config.js           # Configuration
│   ├── database/
│   │   ├── db.js           # Database wrapper
│   │   └── schema.sql      # Database schema
│   ├── middleware/
│   │   ├── auth.js         # JWT authentication
│   │   ├── rateLimiter.js  # Rate limiting
│   │   ├── upload.js       # File upload
│   │   └── validator.js    # Input validation
│   ├── routes/
│   │   ├── auth.js         # Auth routes
│   │   ├── events.js       # Public event routes
│   │   ├── eventsAdmin.js  # Admin event routes
│   │   ├── registrations.js # Registration routes
│   │   ├── checkin.js      # Check-in routes
│   │   ├── gallery.js      # Gallery routes
│   │   ├── settings.js     # Settings routes
│   │   └── users.js        # User management
│   └── utils/
│       ├── helpers.js      # Helper functions
│       └── qr.js           # QR code generation
├── frontend/
│   ├── src/
│   │   ├── components/     # Reusable components
│   │   ├── pages/
│   │   │   ├── public/     # Public pages
│   │   │   ├── admin/      # Admin pages
│   │   │   └── officer/    # Officer pages
│   │   ├── hooks/          # Custom hooks
│   │   ├── locales/        # i18n translations
│   │   └── utils/          # Utilities
│   └── dist/               # Built files
└── README.md
```

## 🔌 API Endpoints

### Public
- `GET /api/events` - List active events
- `GET /api/events/:slug` - Get event detail
- `POST /api/registrations` - Register for event
- `GET /api/registrations/ticket/:code` - Get ticket info
- `GET /api/settings` - Get site settings
- `GET /api/gallery` - Get gallery photos

### Auth
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `POST /api/auth/refresh` - Refresh token

### Admin (Protected)
- `GET /api/events/admin/all` - All events
- `POST /api/events` - Create event
- `PUT /api/events/:id` - Update event
- `DELETE /api/events/:id` - Delete event
- `GET /api/users` - List users
- `POST /api/users` - Create user
- `PUT /api/settings` - Update settings

### Officer (Protected)
- `POST /api/checkin/:eventId/:code` - Check-in
- `POST /api/checkin/undo/:eventId/:code` - Undo check-in
- `GET /api/checkin/stats/:eventId` - Check-in stats

## ⚙️ Environment Variables

Buat file `.env` di folder backend (opsional):

```env
NODE_ENV=production
PORT=3001
JWT_SECRET=your-secret-key
COOKIE_SECRET=your-cookie-secret
```

## 📄 License

MIT License - PKAG ASTRA 2026
