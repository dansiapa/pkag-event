# PKAG Event - Deployment Guide

> **Hosting di AWS (App Runner + RDS PostgreSQL)?** Lihat [deploy/aws/README.md](deploy/aws/README.md).
> Panduan di bawah ini untuk Vercel + Turso (tetap didukung).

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

**MFA admin (verifikasi 2 langkah):**

Login role **admin** (panel event & absensi) wajib MFA: aplikasi authenticator
(Google/Microsoft Authenticator, Authy), dengan kode via email sebagai cadangan.

```
MFA_SECRET=<random-64-char-string>   # disarankan; kunci enkripsi secret authenticator
RESEND_API_KEY=<...>                 # wajib agar opsi "kirim kode ke email" muncul
MAIL_FROM="PKAG Event <no-reply@domain-anda>"
# MFA_DISABLED=true                  # HANYA darurat / dev lokal: mematikan MFA admin
```

- Tanpa `MFA_SECRET`, kunci diturunkan dari `JWT_SECRET`. Mengganti `MFA_SECRET`
  (atau `JWT_SECRET` bila `MFA_SECRET` kosong) membuat semua admin harus
  mendaftarkan ulang authenticator → reset dengan skrip di bawah.
- Admin perlu kolom **email** terisi agar bisa memakai kode email cadangan.
- Admin kehilangan HP dan tidak bisa akses email → reset dari folder `api/`:
  ```
  node scripts/reset-mfa.js event   <username>
  node scripts/reset-mfa.js absensi <username>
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
- **Install Command:** `cd api && npm install`

### Step 4: Deploy

Klik "Deploy" dan tunggu proses selesai.

### Step 5: Create Admin User

Setelah deploy, buka Vercel terminal atau jalankan lokal:

```bash
cd api
node scripts/create-admin.js <username> "<Nama Lengkap>" [email] [password]
```

Atau gunakan Turso CLI:
```sql
INSERT INTO users (username, password_hash, full_name, role) 
VALUES ('admin', '<bcrypt-hash>', 'Administrator', 'admin');
```

### Step 2c: Setup Google Drive (upload file foto/video di form)

**Ringkasan:** file dari form diunggah browser langsung ke Apps Script Web App
(berjalan atas akun Google pemilik folder), sehingga tidak terkena limit body
4,5MB serverless Vercel. Backend hanya memvalidasi + menerbitkan tiket HMAC.
**Folder tujuan & secret TIDAK ditulis di kode** (temuan SAST CWE-798). Isi lewat
Script Properties (Apps Script) dan env (backend). Secret di kedua sisi harus sama.

**Langkah (sekali saja):**
1. Buat secret acak (min. 32 karakter): `openssl rand -hex 32`
2. Buka https://script.google.com → New project → tempel isi `apps-script/Code.gs`
3. Project Settings → **Script Properties** → tambahkan `ROOT_FOLDER_ID` (ID folder Drive tujuan)
   dan `UPLOAD_SECRET` (secret dari langkah 1)
4. Deploy → New deployment → **Web app** → *Execute as: Me*, *Who has access: Anyone* → Authorize → salin **Web app URL**
5. Tambahkan env var berikut di Vercel / AWS:

```
APPS_SCRIPT_UPLOAD_URL=<Web app URL hasil deploy Apps Script>
APPS_SCRIPT_SECRET=<secret yang sama dengan UPLOAD_SECRET>
```

**Opsional (verifikasi lebih ketat via service account)** — bila ingin backend
memverifikasi ulang file di Drive, tambahkan:

```
GOOGLE_SERVICE_ACCOUNT_EMAIL=<client_email dari JSON service account>
GOOGLE_PRIVATE_KEY=<private_key dari JSON, paste utuh dengan \n>
GOOGLE_DRIVE_FOLDER_ID=<ID folder Drive tujuan>
```

Tanpa kredensial itu, upload tetap berfungsi normal (Apps Script sudah
memvalidasi tiket & ukuran file).

### Galeri -> Google Drive (WAJIB service account)

Foto galeri juga diunggah ke Google Drive lewat jembatan Apps Script yang sama
(dengan sub-folder `Galeri`), tetapi **tidak** lewat Cloudinary.

Bedanya dengan form: foto galeri ditampilkan di halaman publik, jadi backend
harus bisa **(a)** memverifikasi file dan **(b)** membuat file bisa diakses
"anyone with the link" agar `lh3.googleusercontent.com` bisa menyajikan thumbnail
dan ukuran penuh langsung ke browser. Keduanya hanya bisa dilakukan bila
ketiga env var di atas terisi.

Tanpa `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_PRIVATE_KEY` /
`GOOGLE_DRIVE_FOLDER_ID`:
- upload tetap tersimpan, **tapi** file tidak dijadikan publik sehingga fotonya
  tidak muncul di galeri publik (muncul kotak kosong),
- backend tidak bisa menghapus file di Drive saat admin menghapus foto.

Foto lama yang tersimpan di Cloudinary (`image_path` berawalan `http`) tetap
tampil normal.

4. Di form builder (admin), pilih tipe pertanyaan **"Upload File (Foto/Video)"**
   untuk mengatur jenis file (Foto & Video / Foto saja / Video saja) dan ukuran
   maksimal (MB). Sub-folder per nama pertanyaan dibuat otomatis di Drive.

---

## 🔧 Development Lokal

### Backend
```bash
cd api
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
