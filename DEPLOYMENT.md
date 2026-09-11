# PKAG Event - Deployment Guide

## 🚀 Deploy ke Vercel (Gratis)

### Prerequisites
- Akun GitHub (sudah ada)
- Akun Vercel (sign up dengan GitHub)
- Akun Turso (sudah ada, database sudah dibuat)

### Step 1: Import Project ke Vercel

1. Buka https://vercel.com
2. Login dengan GitHub
3. Klik "Add New..." → "Project"
4. Import repository `pkag-event`
5. Pilih branch: `vercel-deploy`

### Step 2: Configure Environment Variables

Di Vercel project settings, tambahkan environment variables:

```
TURSO_DATABASE_URL=libsql://pkag-event-dansiapa.aws-ap-northeast-1.turso.io
TURSO_AUTH_TOKEN=<your-turso-auth-token>
JWT_SECRET=<generate-random-64-char-string>
COOKIE_SECRET=<generate-random-64-char-string>
NODE_ENV=production
CLOUDINARY_CLOUD_NAME=<your-cloudinary-cloud-name>
CLOUDINARY_API_KEY=<your-cloudinary-api-key>
CLOUDINARY_API_SECRET=<your-cloudinary-api-secret>
```

**Generate random secret:**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Step 2b: Setup Cloudinary (untuk upload gambar)

1. Buka https://cloudinary.com dan buat akun gratis
2. Di Dashboard, copy:
   - **Cloud Name** → `CLOUDINARY_CLOUD_NAME`
   - **API Key** → `CLOUDINARY_API_KEY`
   - **API Secret** → `CLOUDINARY_API_SECRET`
3. Tambahkan ke Environment Variables di Vercel

### Step 3: Configure Build Settings

- **Framework Preset:** Other
- **Build Command:** `cd frontend && npm install && npm run build`
- **Output Directory:** `frontend/dist`
- **Install Command:** `cd backend && npm install`

### Step 4: Deploy

Klik "Deploy" dan tunggu proses selesai.

### Step 5: Create Admin User

Setelah deploy, buka Vercel terminal atau jalankan lokal:

```bash
cd backend
node create-admin.js
```

Atau gunakan Turso CLI:
```sql
INSERT INTO users (username, password_hash, full_name, role) 
VALUES ('admin', '<bcrypt-hash>', 'Administrator', 'admin');
```

---

## 🔧 Development Lokal

### Backend
```bash
cd backend
npm install
cp .env.example .env  # Edit dengan credentials Turso
npm start
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

---

## 📦 Tech Stack

- **Frontend:** React + Vite + Tailwind CSS
- **Backend:** Express.js + Node.js
- **Database:** Turso (SQLite cloud)
- **Hosting:** Vercel (Serverless)

---

## 🔐 Security Notes

1. Jangan commit file `.env`
2. Regenerate Turso auth token jika terekspos
3. Gunakan JWT_SECRET yang kuat (min 64 karakter)
4. Enable HTTPS (otomatis di Vercel)
