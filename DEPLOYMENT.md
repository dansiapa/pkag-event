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

### Step 2c: Setup Google Drive (upload file foto/video di form)

**Ringkasan:** file dari form diunggah browser langsung ke Apps Script Web App
(berjalan atas akun Google pemilik folder), sehingga tidak terkena limit body
4,5MB serverless Vercel. Backend hanya memvalidasi + menerbitkan tiket HMAC +
memverifikasi hasilnya via service account.

1. Ikuti langkah lengkap di header file `apps-script/Code.gs`
   (deploy Web app: Execute as = Me, Access = Anyone).
2. Isi Script Properties di Apps Script:
   - `ROOT_FOLDER_ID` = ID folder Google Drive tujuan
   - `UPLOAD_SECRET` = sama dengan `APPS_SCRIPT_SECRET`
3. Tambahkan Environment Variables di Vercel:

```
APPS_SCRIPT_UPLOAD_URL=<Web app URL hasil deploy Apps Script>
APPS_SCRIPT_SECRET=<secret yang sama dengan UPLOAD_SECRET>
GOOGLE_SERVICE_ACCOUNT_EMAIL=<client_email dari file JSON service account>
GOOGLE_PRIVATE_KEY=<nilai private_key dari JSON, paste utuh dengan \n>
GOOGLE_DRIVE_FOLDER_ID=<ID folder Drive tujuan>
```

4. Di form builder (admin), pilih tipe pertanyaan **"Upload File (Foto/Video)"**
   untuk mengatur jenis file (Foto & Video / Foto saja / Video saja) dan ukuran
   maksimal (MB). Sub-folder per nama pertanyaan dibuat otomatis di Drive.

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
