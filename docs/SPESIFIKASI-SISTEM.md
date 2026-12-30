# Spesifikasi & Kebutuhan Minimum Sistem — PKAG Event

Dokumen ini menjelaskan apa yang dibutuhkan untuk menjalankan dan memakai sistem
PKAG Event, beserta ringkasan fungsi tiap modul. Isinya disusun dari kode di
repositori ini per Desember 2026.

---

## 1. Ringkasan Sistem

PKAG Event adalah aplikasi web untuk mengelola acara PKAG ASTRA. Terdiri dari dua
bagian besar:

| Bagian | Fungsi utama | Pengguna |
|---|---|---|
| **Event & Registrasi** | Daftar event, registrasi peserta, e-ticket QR, check-in, galeri, form dinamis | Publik, Admin, Officer, Usher |
| **Absensi Panitia** | Login anggota, form konfirmasi kehadiran (+ transport & Go Corp), scan barcode lokasi, konsumsi, laporan | Admin, Koordinator, Anggota |

Keduanya berjalan di satu aplikasi web (satu domain), dengan **database terpisah**
untuk Event dan untuk Absensi.

---

## 2. Arsitektur

```
 Browser (HP / Laptop)
        │  HTTPS
        ▼
 ┌───────────────────────────── Vercel ─────────────────────────────┐
 │  Frontend statis (React + Vite)    /         → frontend/dist      │
 │  API serverless (Node + Express)   /api/*    → api/index.js       │
 └──────────────────────────────────────────────────────────────────┘
        │                │                 │                 │
        ▼                ▼                 ▼                 ▼
  Turso (libSQL)    Cloudinary       Google Apps Script    Resend
  DB Event &        gambar poster    + Google Drive        email
  DB Absensi        (lama)           upload form & galeri  (opsional)
```

| Komponen | Teknologi |
|---|---|
| Frontend | React 18, Vite 7, Tailwind CSS 3, Zustand, React Router 7, Axios, html5-qrcode |
| Backend / API | Node.js, Express 5, JWT, bcryptjs, helmet, express-rate-limit, express-validator, xss, qrcode |
| Database | Turso / libSQL (SQLite di cloud); file SQLite lokal untuk pengembangan |
| Hosting | Vercel (frontend statis + API serverless) |

---

## 3. Kebutuhan Minimum Server / Hosting

### 3a. Deploy standar (direkomendasikan): Vercel + Turso

Tidak perlu server sendiri. Yang dibutuhkan:

| Kebutuhan | Minimum | Catatan |
|---|---|---|
| Akun Vercel | Paket Hobby (gratis) | Paket Pro disarankan bila dipakai resmi organisasi atau trafik tinggi |
| Akun Turso | Paket gratis | 2 database: Event dan Absensi |
| Akun GitHub | — | Sumber deploy otomatis |
| Domain | Subdomain bawaan `*.vercel.app` | Domain sendiri opsional |
| HTTPS | Wajib | Otomatis dari Vercel; **kamera untuk scan QR hanya jalan di HTTPS** |

Batasan platform yang perlu diketahui:
- Ukuran body request ke API serverless Vercel maks. **±4,5 MB**. Karena itu upload
  foto/video form dikirim langsung ke Google Apps Script, bukan lewat API.
- API membatasi body JSON **1 MB**; lampiran profil Go Corp dikompres di browser
  dan dibatasi ±900 KB.

### 3b. Self-host (alternatif, bila tidak memakai Vercel)

Perkiraan untuk satu event dengan ratusan sampai ±2.000 peserta:

| Kebutuhan | Minimum | Disarankan |
|---|---|---|
| CPU | 1 vCPU | 2 vCPU |
| RAM | 1 GB | 2 GB |
| Penyimpanan | 5 GB | 20 GB SSD |
| OS | Linux (Ubuntu 22.04+) atau Windows Server | Ubuntu 24.04 LTS |
| Runtime | **Node.js 20 LTS** | Node.js 22/24 LTS |
| Reverse proxy | Nginx / Caddy dengan sertifikat HTTPS | — |
| Process manager | PM2 / systemd | — |
| Jaringan | IP publik + port 443 | — |

Angka di atas adalah perkiraan, bukan hasil uji beban.

---

## 4. Layanan Pihak Ketiga

| Layanan | Wajib? | Dipakai untuk | Env var |
|---|---|---|---|
| Turso | **Wajib** | Database Event & Absensi | `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `ABSENSI_TURSO_DATABASE_URL`, `ABSENSI_TURSO_AUTH_TOKEN` |
| Google Apps Script + Drive | Wajib bila memakai upload file di form / galeri | Simpan foto/video | `APPS_SCRIPT_UPLOAD_URL`, `APPS_SCRIPT_SECRET` |
| Google Service Account | Wajib untuk galeri publik | Jadikan foto galeri publik & bisa dihapus | `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_DRIVE_FOLDER_ID` |
| Cloudinary | Opsional (data lama) | Gambar poster/galeri lama | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| Resend | Opsional | Kirim email | `RESEND_API_KEY`, `MAIL_FROM` |

---

## 5. Konfigurasi (Environment Variables)

**Wajib di production:**

| Variabel | Keterangan |
|---|---|
| `NODE_ENV` | `production` |
| `JWT_SECRET`, `COOKIE_SECRET` | String acak min. 64 karakter |
| `ABSENSI_JWT_SECRET` | Secret JWT modul absensi (string acak) |
| `MFA_SECRET` | Kunci enkripsi secret authenticator admin (string acak; bawaan diturunkan dari `JWT_SECRET`) |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Database Event |
| `ABSENSI_TURSO_DATABASE_URL`, `ABSENSI_TURSO_AUTH_TOKEN` | Database Absensi |
| `ALLOWED_ORIGINS` / `FRONTEND_URL` / `APP_URL` | Domain aplikasi (untuk CORS & link) |

**Opsional (punya nilai bawaan):**

| Variabel | Bawaan / fungsi |
|---|---|
| `ABSENSI_SESSION_IDLE_MINUTES` | 5 — auto-logout absensi bila tidak aktif |
| `ABSENSI_ADMIN_USERNAME`, `ABSENSI_ADMIN_PASSWORD` | Opsional. Akun admin absensi awal, dibuat hanya bila tabel `absensi_users` masih kosong dan keduanya diisi (password min. 8 karakter, huruf besar, kecil & angka). Tanpa nilai bawaan — cara utama: `node scripts/create-absensi-admin.js <username> "<Nama Lengkap>"`. Hapus env ini setelah login pertama. |
| `MAX_FILE_SIZE` | 15 MB (maks. 25 MB) |
| `RATE_LIMIT_*` | Batas jumlah request per jendela waktu |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Masa berlaku token |

Buat secret acak dengan:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 6. Kebutuhan Minimum Perangkat Pengguna

### Browser

| Browser | Versi minimum |
|---|---|
| Google Chrome / Chrome Android | 107+ |
| Microsoft Edge | 107+ |
| Mozilla Firefox | 104+ |
| Safari (macOS / iPhone / iPad) | 16+ (iOS 16+) |

Batas ini mengikuti target build bawaan Vite 7. Browser lama (mis. Internet
Explorer) tidak didukung. JavaScript dan cookie harus aktif.

### Perangkat per peran

| Peran | Perangkat minimum | Kebutuhan khusus |
|---|---|---|
| Peserta publik | HP / laptop apa saja dengan browser di atas | — |
| Anggota absensi | Smartphone Android 9+ / iOS 16+ | **Kamera** untuk scan barcode lokasi & konsumsi; izin kamera di browser |
| Usher / petugas check-in | Smartphone dengan kamera belakang, autofocus | Layar ≥ 5,5"; baterai cukup / powerbank untuk durasi acara |
| Admin / Koordinator | Laptop / PC, layar ≥ 1366×768 | Excel / Google Sheets untuk membuka CSV; aplikasi pembuka ZIP |

### Koneksi internet

| Peran | Minimum |
|---|---|
| Peserta & anggota | 3G/4G stabil (± 1 Mbps) |
| Usher di lokasi | 4G stabil atau Wi-Fi lokasi; sistem **tidak bisa dipakai offline** |
| Admin (unduh CSV + gambar) | ± 5 Mbps |

---

## 7. Spesifikasi Fungsional

### 7a. Modul Event & Registrasi

| Fitur | Admin | Officer | Usher | Publik |
|---|:-:|:-:|:-:|:-:|
| Lihat event & detail | ✓ | ✓ | — | ✓ |
| Registrasi event & e-ticket QR | — | — | — | ✓ |
| Kelola event (buat/ubah/hapus, poster) | ✓ | lihat | — | — |
| Data registrasi & export CSV | ✓ | lihat | — | — |
| Check-in scan QR / kode tiket | ✓ | ✓ | ✓ | — |
| Form dinamis (survey/feedback) & jawabannya | ✓ | lihat | — | isi |
| Galeri foto | ✓ | — | — | lihat |
| Kelola user, pengaturan & tema website | ✓ | — | — | — |

Tampilan publik mendukung Bahasa Indonesia & English.

### 7b. Modul Absensi Panitia

Peran: **Admin > Koordinator > Anggota**.

| Fitur | Admin | Koordinator | Anggota |
|---|:-:|:-:|:-:|
| Login (auto-logout 5 menit idle, logout saat deploy baru) | ✓ | ✓ | ✓ |
| Kelola anggota & user absensi | ✓ | — | — |
| Titik absensi: buat, ubah, buka/tutup, cetak barcode | ✓ | ✓ | — |
| Titik absensi: ganti kode barcode, hapus | ✓ | — | — |
| Scan barcode lokasi untuk absen | ✓ | ✓ | ✓ |
| Pantau kehadiran live, absen manual, batalkan absen | ✓ | ✓ | — |
| Form konfirmasi kehadiran: buat, buka/tutup, rekap, reset jawaban | ✓ | — | — |
| Isi form konfirmasi kehadiran (sekali per form) | ✓ | ✓ | ✓ |
| Titik konsumsi (barcode otomatis per form), izin khusus, log | ✓ | — | — |
| Scan barcode konsumsi (bisa multi-pax) | ✓ | ✓ | ✓ |
| Laporan kehadiran & konsumsi + export CSV | ✓ | ✓ | — |
| Riwayat absensi sendiri | ✓ | ✓ | ✓ |

**Aturan form konfirmasi kehadiran:**
- Pilih **Hadir** / **Tidak Hadir**, catatan opsional.
- Bila **Butuh transport** aktif, wajib pilih minimal satu: *dijemput* atau
  *diantar pulang*.
- *Dijemput*: titik penjemputan, waktu penjemputan (WIB), dan link Google Maps wajib.
- *Diantar pulang*: titik pengantaran dan link Google Maps wajib.
- *Go Corp*: wajib lampirkan gambar profil Gojek (PNG/JPG/WebP, dikompres otomatis).
- Aturan dicek di browser **dan** di server.

**Rekap & unduhan admin:**
- Tabel rekap: Nama, Tipe Anggota, Divisi, Status, Catatan, Transport, Waktu.
- CSV: + Username, No. Telp, detail jemput/antar, link Maps, Go Corp. CSV
  ber-BOM UTF-8 agar terbaca benar di Excel.
- "CSV + Gambar": ZIP berisi CSV dan lampiran profil Go Corp.

Semua waktu ditampilkan dalam **WIB (GMT+7)**.

---

## 8. Spesifikasi Keamanan

| Aspek | Implementasi |
|---|---|
| Transport data | HTTPS wajib |
| Password | bcrypt (12 salt rounds) |
| Autentikasi | JWT + daftar token yang dicabut; sesi absensi idle 5 menit |
| MFA admin | Wajib untuk role admin (event & absensi): authenticator TOTP + kode email cadangan; secret terenkripsi AES-256-GCM; kode sekali pakai; 5 kode salah → kunci 15 menit |
| Brute force | Rate limiting + kunci akun setelah 5 kali gagal login |
| Injeksi SQL | Seluruh query memakai parameter |
| XSS | Sanitasi input (`xss`), validasi (`express-validator`); link Maps hanya `http(s)` |
| HTTP header | `helmet` |
| Upload file | Validasi MIME & ukuran, nama file acak (UUID), tiket HMAC untuk Apps Script |
| CORS | Hanya domain di `ALLOWED_ORIGINS` |

Data pribadi yang disimpan: nama, username, email, no. telp, divisi, perusahaan,
titik jemput/antar, dan gambar profil Go Corp. Jawaban form (termasuk transport
dan gambar Go Corp) hanya bisa dilihat Admin; Koordinator melihat laporan
kehadiran dan konsumsi.

---

## 9. Batasan Sistem

- Tidak ada mode offline; scan dan isi form butuh internet.
- Scan QR butuh izin kamera dan HTTPS.
- Satu anggota hanya bisa mengisi satu kali per form; perubahan lewat admin.
- Kapasitas mengikuti kuota paket Vercel dan Turso yang dipakai; belum ada hasil
  uji beban resmi.
