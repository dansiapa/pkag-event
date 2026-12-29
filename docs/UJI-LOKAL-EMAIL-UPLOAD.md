# Uji Lokal: Email & Upload (Docker Desktop)

Panduan menguji **pengiriman email** (tiket, kode MFA, kirim ulang) dan **upload**
(poster event, file form, foto galeri) di laptop, memakai image Docker yang sama dengan
produksi AWS.

> Semua perintah dijalankan dari folder root repo (folder yang berisi `docker-compose.yml`).
> Contoh di bawah memakai PowerShell.

---

## 0. Persiapan

1. **Docker Desktop** menyala (pojok kiri bawah: *Engine running*). Cek: `docker version`
   harus menampilkan bagian **Server**.
2. Buat file **`.env`** di root repo (sejajar `docker-compose.yml`). File ini sudah ada di
   `.gitignore`, jadi tidak akan ter-commit. Docker Compose membacanya otomatis.
3. Setiap kali `.env` diubah, jalankan ulang:

   ```powershell
   docker compose up --build -d
   ```

4. Buat akun admin (sekali). Isi email asli bila ingin menguji kode MFA via email:

   ```powershell
   docker compose exec app node scripts/create-admin.js admin "Administrator" email-anda@contoh.com Admin12345
   ```

   Login: http://localhost:8080/admin/login

Cek env sudah masuk ke container:

```powershell
docker compose exec app printenv MAIL_DRIVER SMTP_HOST MAIL_FROM POSTER_STORAGE GCS_BUCKET
```

---

## 1. Email

Aplikasi mengirim email lewat **SMTP** (`MAIL_DRIVER=smtp`) atau **Resend**
(`MAIL_DRIVER=resend`). Pilih salah satu cara uji di bawah.

### 1A. Mailpit — kotak masuk palsu (disarankan untuk uji awal)

Tidak ada email yang benar-benar keluar; semua email ditangkap dan bisa dilihat di browser.
Cocok untuk mengecek tampilan email & QR tanpa akun email apa pun.

`.env`:

```env
MAIL_DRIVER=smtp
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_SECURE=false
MAIL_FROM=PKAG Event <no-reply@pkag.local>
```

Jalankan dengan profile `mail`:

```powershell
docker compose --profile mail up --build -d
```

Buka **http://localhost:8025**. Semua email yang dikirim aplikasi muncul di sana.

### 1B. Gmail — email sungguhan ke inbox Anda

1. Aktifkan **2-Step Verification**: https://myaccount.google.com/security
2. Buat **App Password**: https://myaccount.google.com/apppasswords → nama `PKAG Local`
   → salin 16 karakter (tulis tanpa spasi).

`.env`:

```env
MAIL_DRIVER=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=email-anda@gmail.com
SMTP_PASS=abcdefghijklmnop
MAIL_FROM=PKAG Event <email-anda@gmail.com>
```

`MAIL_FROM` **harus** alamat Gmail yang sama (Gmail mengganti pengirim lain).
Batas akun Gmail pribadi ±500 email/hari — cukup untuk uji, bukan untuk produksi.

### 1C. SMTP kantor / Amazon SES

Sama seperti 1B, ganti `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` sesuai penyedia
(contoh host di `deploy/aws/README.md` §8a). Port 25 tidak dipakai; gunakan 587 atau 465
(`SMTP_SECURE=true` untuk 465).

### 1D. Langkah uji email

| # | Uji | Cara | Hasil yang diharapkan |
|---|---|---|---|
| 1 | Koneksi SMTP | `docker compose exec app node scripts/mail-check.js email-anda@contoh.com` | `✅ Terkirim`; email "E-Tiket Uji Email PKAG Event" berisi QR |
| 2 | Email tiket | Buat event di admin → buka halaman event di http://localhost:8080 → daftar dengan email Anda | Email **E-Tiket** dengan QR di isi email + QR sebagai lampiran |
| 3 | Status email | Admin → **Data Pendaftaran** → pilih event | Di kolom Email muncul label **Terkirim** |
| 4 | Kirim ulang | Klik **Kirim Ulang** → konfirmasi | Toast "Email tiket terkirim ke ..."; email kedua masuk; label menunjukkan `· 2x` |
| 5 | Jeda kirim ulang | Klik **Kirim Ulang** lagi < 30 detik | Ditolak: "Tunggu N detik sebelum mengirim ulang" |
| 6 | Email gagal | Ubah `SMTP_PASS` jadi salah → `up -d` → Kirim Ulang | Label **Gagal**, alasan tampil di bawah email (arahkan kursor untuk detail) |
| 7 | Kode MFA via email | Login admin → pada layar verifikasi pilih kirim kode lewat email | Email "Kode verifikasi login: ......" masuk |
| 8 | Export CSV | Data Pendaftaran → **Export CSV** | Ada kolom **Status Email** (Terkirim / Gagal / Tidak dikirim) |

Arti label status email:

| Label | Arti |
|---|---|
| **Terkirim** | Server email menerima email tersebut |
| **Gagal** | Server email menolak / tidak terjangkau — alasan tersimpan di database |
| **Tidak dikirim** | Email belum dikonfigurasi di server saat pendaftaran |
| **Belum tercatat** | Pendaftaran lama, sebelum fitur status email ada |

"Terkirim" berarti diterima server SMTP; email masih mungkin masuk **Spam** penerima.

### 1E. Bila email bermasalah

```powershell
docker compose logs app | Select-String Mailer
```

| Pesan | Penyebab / solusi |
|---|---|
| `Email belum dikonfigurasi (SMTP_HOST kosong)` | `.env` tidak terbaca — pastikan di root repo, lalu `up --build -d` |
| `Invalid login` / `535-5.7.8` | App Password / password SMTP salah |
| `ETIMEDOUT` / `ECONNREFUSED` | Jaringan memblokir port 587 — coba jaringan lain atau port 465 + `SMTP_SECURE=true` |
| `getaddrinfo ENOTFOUND mailpit` | Mailpit belum jalan — pakai `docker compose --profile mail up -d` |
| Terkirim tapi tidak ada di inbox | Cek folder **Spam**; untuk Gmail cek juga folder **Terkirim** |

---

## 2. Upload poster event

Poster disimpan di **Google Cloud Storage** (`POSTER_STORAGE=gcs`) atau **Cloudinary**
(`POSTER_STORAGE=cloudinary`).

### 2A. Google Cloud Storage

Butuh project Google Cloud (bucket kecil untuk uji praktis gratis / sangat murah).

1. **Bucket** — Console → Cloud Storage → *Create bucket*
   - Nama unik, mis. `pkag-event-dev-<nama>`; region `asia-southeast2` (Jakarta)
   - Access control **Uniform**; matikan *Enforce public access prevention*
2. **Service account** — IAM & Admin → Service Accounts → *Create* (mis. `pkag-uploader`)
   → tab **Keys** → *Add key* → *JSON* → file JSON terunduh.
   (Boleh memakai service account Google Drive yang sudah ada.)
3. **Izin bucket** — bucket → *Permissions* → *Grant access*:
   - service account → **Storage Object Admin**
   - `allUsers` → **Storage Object Viewer** (agar poster tampil di halaman publik)
4. `.env` — ambil `client_email` dan `private_key` dari file JSON:

   ```env
   POSTER_STORAGE=gcs
   GCS_BUCKET=pkag-event-dev-nama
   GOOGLE_SERVICE_ACCOUNT_EMAIL=pkag-uploader@nama-project.iam.gserviceaccount.com
   GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEv...isi...\n-----END PRIVATE KEY-----\n"
   ```

   `GOOGLE_PRIVATE_KEY` ditulis **satu baris** persis seperti di file JSON (dengan `\n`),
   diapit tanda kutip ganda.

5. Jalankan ulang (`docker compose up --build -d`), lalu cek koneksi:

   ```powershell
   docker compose exec app node scripts/gcs-check.js
   ```

   Harus tampil ✅ untuk upload, baca publik, dan hapus.

### 2B. Cloudinary (alternatif)

```env
POSTER_STORAGE=cloudinary
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

### 2C. Langkah uji poster

| # | Uji | Hasil yang diharapkan |
|---|---|---|
| 1 | Admin → Events → buat event dengan poster (JPG/PNG/WebP) | Poster tampil di daftar event admin & halaman publik |
| 2 | Klik kanan poster → *Open image in new tab* | URL diawali `https://storage.googleapis.com/<bucket>/events/...` (GCS) atau `res.cloudinary.com` |
| 3 | Edit event → ganti poster | Poster baru tampil; file lama hilang dari bucket (cek di Console) |
| 4 | Hapus event | File poster ikut terhapus dari bucket |

GCS menyimpan gambar apa adanya (tanpa kompresi otomatis seperti Cloudinary) — kompres
poster besar sebelum diunggah.

---

## 3. Upload file form & foto galeri (Apps Script + Google Drive)

File lampiran form dan foto galeri diunggah browser ke **Google Apps Script**, lalu disimpan
di **Google Drive**. Panduan memasang Apps Script ada di `DEPLOYMENT.md` dan `apps-script/Code.gs`.

`.env`:

```env
APPS_SCRIPT_UPLOAD_URL=https://script.google.com/macros/s/XXXX/exec
APPS_SCRIPT_SECRET=<sama persis dengan SECRET di Code.gs>
GOOGLE_SERVICE_ACCOUNT_EMAIL=...
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GOOGLE_DRIVE_FOLDER_ID=<ID folder Drive tujuan>
```

Cek koneksi Drive:

```powershell
docker compose exec app node scripts/drive-check.js
```

| # | Uji | Hasil yang diharapkan |
|---|---|---|
| 1 | Admin → Forms → buat form dengan field upload file → isi form dari halaman publik & lampirkan file | Upload selesai tanpa error |
| 2 | Admin → Form Responses → buka jawaban | Link file bisa dibuka (file ada di sub-folder form di Drive) |
| 3 | Admin → Gallery → unggah foto | Foto tampil di galeri publik |
| 4 | Hapus foto galeri | Foto hilang dari galeri & Drive |

---

## 4. Contoh `.env` lengkap (uji lokal)

```env
# Email — Mailpit (ganti ke blok Gmail di §1B untuk email sungguhan)
MAIL_DRIVER=smtp
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_SECURE=false
MAIL_FROM=PKAG Event <no-reply@pkag.local>

# Poster — Google Cloud Storage
POSTER_STORAGE=gcs
GCS_BUCKET=pkag-event-dev-nama
GOOGLE_SERVICE_ACCOUNT_EMAIL=pkag-uploader@nama-project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"

# File form & galeri — Apps Script + Drive (opsional)
APPS_SCRIPT_UPLOAD_URL=
APPS_SCRIPT_SECRET=
GOOGLE_DRIVE_FOLDER_ID=
```

---

## 5. Perintah berguna

| Perintah | Fungsi |
|---|---|
| `docker compose up --build -d` | Build ulang & jalankan (setelah ubah kode atau `.env`) |
| `docker compose --profile mail up --build -d` | Sama, plus Mailpit |
| `docker compose logs -f app` | Lihat log aplikasi |
| `docker compose exec db psql -U pkag -d pkag -c "SELECT id, email, email_status, email_attempts, email_error FROM registrations;"` | Lihat status email di database |
| `docker compose down` | Matikan (data tetap) |
| `docker compose down -v` | Matikan & hapus semua data Postgres lokal |
