# Deploy PKAG Event ke AWS (App Runner + RDS PostgreSQL)

Panduan ini memindahkan aplikasi dari **Vercel + Turso** ke **AWS**. Hasil akhirnya:
satu container (API + frontend) di **App Runner**, database di **RDS PostgreSQL**.

---

## 1. Arsitektur

```
 Pengguna (HTTPS)
      │
      ▼
 AWS App Runner  ── container "pkag-event" (port 8080)
      │              ├─ /api/*   → API Node/Express
      │              └─ /*       → frontend React (hasil build)
      │  VPC connector
      ▼
 Amazon RDS PostgreSQL 16  

 Layanan luar: server SMTP (email), Google Cloud Storage (poster),
 Google Apps Script + Drive (file form & galeri)
```

| Komponen | Layanan AWS | Catatan |
|---|---|---|
| Image container | **ECR** (Elastic Container Registry) | Menyimpan image Docker |
| Aplikasi | **App Runner** | HTTPS, auto-scaling, health check `/health` |
| Database | **RDS PostgreSQL 16** | Satu database untuk modul Event & Absensi |
| Keluar ke internet dari VPC | **NAT Gateway** | Dibutuhkan agar app bisa menjangkau SMTP & Google (lihat §5) |
| Rahasia | **Secrets Manager** | Password DB, JWT secret, API key |

Region yang disarankan: **ap-southeast-1 (Singapura)**. Sebelum mulai, pastikan App Runner
tersedia di region pilihan Anda (cek di konsol AWS → App Runner); bila tidak ada di
region tersebut, pakai **ECS Fargate** dengan image yang sama.

---

## 2. Prasyarat

- Akun AWS dengan akses ke ECR, App Runner, RDS, VPC, Secrets Manager
- [AWS CLI v2](https://aws.amazon.com/cli/) sudah `aws configure`
- Docker Desktop
- Repo ini, branch `feat/aws-postgres`

---

## 3. Uji di laptop dulu (Docker Compose)

Menjalankan image yang sama dengan produksi + PostgreSQL lokal:

```powershell
docker compose up --build
```

Buat akun admin (di terminal lain):

```powershell
docker compose exec app node scripts/create-admin.js admin "Administrator"
```

Buka http://localhost:8080 → login admin. Admin absensi: `adminabsensi` / `Absensi2026!`
(wajib ganti password saat login pertama).

Hapus semua data lokal: `docker compose down -v`.

Uji email (SMTP / Mailpit), kirim ulang tiket, dan upload poster/file secara lokal:
lihat [`docs/UJI-LOKAL-EMAIL-UPLOAD.md`](../../docs/UJI-LOKAL-EMAIL-UPLOAD.md).

---

## 4. Variabel lingkungan

Contoh lengkap: [`app.env.example`](app.env.example).

| Variabel | Wajib | Keterangan |
|---|:-:|---|
| `DB_DRIVER` | ✓ | `postgres` (sudah diset di image) |
| `DATABASE_URL` | ✓ | `postgres://USER:PASSWORD@ENDPOINT:5432/pkag` — **simpan di Secrets Manager** |
| `DATABASE_SSL` | ✓ | `verify` untuk RDS (sudah diset di image; bundle CA RDS ikut di image) |
| `JWT_SECRET`, `COOKIE_SECRET`, `ABSENSI_JWT_SECRET` | ✓ | String acak 64 karakter — **Secrets Manager** |
| `APP_URL`, `FRONTEND_URL`, `ALLOWED_ORIGINS` | ✓ | Domain aplikasi, mis. `https://event.domain-anda.id` |
| `MFA_SECRET` | ✓ | Kunci enkripsi MFA admin — isi sekali, **jangan diganti** setelah admin memakai MFA |
| `MAIL_DRIVER` | – | `smtp` atau `resend` (kosong: smtp bila `SMTP_HOST` diisi) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | ✓* | Server email untuk tiket & kode MFA cadangan (§8a) |
| `MAIL_FROM` | ✓* | Pengirim, mis. `PKAG Event <no-reply@domain-anda.id>` |
| `RESEND_API_KEY` | – | Hanya bila `MAIL_DRIVER=resend` |
| `POSTER_STORAGE` | – | `gcs` atau `cloudinary` (kosong: gcs bila `GCS_BUCKET` diisi) |
| `GCS_BUCKET`, `GCS_PUBLIC_URL` | ✓* | Bucket poster event (§8b) |
| `CLOUDINARY_*` | – | Hanya bila `POSTER_STORAGE=cloudinary` / menghapus poster lama di Cloudinary |
| `APPS_SCRIPT_UPLOAD_URL`, `APPS_SCRIPT_SECRET`, `GOOGLE_*` | – | Upload file form & galeri |
| `DATABASE_POOL_MAX` | – | Bawaan 10 koneksi per instance |
| `BUILD_ID` | – | Diisi otomatis saat build; berubah tiap deploy → sesi lama logout |

Buat secret acak:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 5. Jaringan (VPC)

App Runner perlu dua arah:

1. **Ke RDS** (private) → lewat **VPC connector**.
2. **Ke internet** (SMTP, Google Cloud Storage, Apps Script) → begitu VPC connector dipakai, *semua*
   lalu lintas keluar lewat VPC, jadi subnet connector harus **private subnet dengan
   rute ke NAT Gateway**.

Langkah (konsol VPC):

1. Pakai VPC default atau buat baru dengan **2 public subnet + 2 private subnet** (2 AZ).
   Wizard "VPC and more" bisa membuat sekaligus, pilih **NAT gateways: In 1 AZ**.
2. Buat **Security Group `pkag-apprunner-sg`** — tanpa inbound rule.
3. Buat **Security Group `pkag-rds-sg`** — inbound: PostgreSQL (5432) dari source
   `pkag-apprunner-sg`.

> Alternatif tanpa NAT (lebih murah, kurang aman): RDS dibuat *Publicly accessible* dengan
> SSL wajib, App Runner tanpa VPC connector. Karena IP keluar App Runner tidak tetap,
> port 5432 harus dibuka lebih luas — **tidak disarankan untuk data produksi**.

---

## 6. Buat database RDS PostgreSQL

Konsol **RDS → Create database**:

| Pengaturan | Nilai |
|---|---|
| Engine | PostgreSQL 16 |
| Template | Production (atau Dev/Test untuk percobaan) |
| DB instance identifier | `pkag-db` |
| Master username | `pkag_admin` (password simpan di Secrets Manager / dikelola RDS) |
| Instance class | `db.t4g.micro` / `db.t4g.small` (cukup untuk skala event) |
| Storage | 20 GB gp3, autoscaling aktif |
| VPC / subnet group | VPC di §5, **private subnet** |
| Public access | **No** |
| Security group | `pkag-rds-sg` |
| Initial database name | `pkag` |
| Backup | Retensi 7 hari |

Setelah status **Available**, catat **Endpoint**, mis.
`pkag-db.xxxxxxxx.ap-southeast-1.rds.amazonaws.com`.

Disarankan membuat user aplikasi terpisah (bukan master). Dari mesin yang bisa
menjangkau RDS (mis. CloudShell di VPC yang sama atau EC2 bastion):

```sql
CREATE USER pkag_app WITH PASSWORD 'GANTI_PASSWORD_KUAT';
GRANT CONNECT ON DATABASE pkag TO pkag_app;
\c pkag
GRANT USAGE, CREATE ON SCHEMA public TO pkag_app;
```

Tabel dibuat **otomatis** oleh aplikasi saat pertama kali start (tidak perlu menjalankan SQL skema).

---

## 7. Build & push image ke ECR

```powershell
$REGION = "ap-southeast-1"
$ACCOUNT = (aws sts get-caller-identity --query Account --output text)
$REPO = "$ACCOUNT.dkr.ecr.$REGION.amazonaws.com/pkag-event"

# sekali saja
aws ecr create-repository --repository-name pkag-event --region $REGION

# setiap rilis
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin "$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
$TAG = (git rev-parse --short HEAD)
docker build --platform linux/amd64 --build-arg BUILD_ID=$TAG -t "${REPO}:$TAG" -t "${REPO}:latest" .
docker push "${REPO}:$TAG"
docker push "${REPO}:latest"
```

> `--platform linux/amd64` wajib bila build di Mac Apple Silicon.

---

## 8. Simpan rahasia di Secrets Manager

Konsol **Secrets Manager → Store a new secret → Other type of secret**, satu secret per nilai
(plaintext), mis.:

- `pkag/DATABASE_URL` → `postgres://pkag_app:PASSWORD@ENDPOINT:5432/pkag`
  (karakter khusus di password harus di-URL-encode, mis. `@` → `%40`)
- `pkag/JWT_SECRET`, `pkag/COOKIE_SECRET`, `pkag/ABSENSI_JWT_SECRET`
- `pkag/MFA_SECRET`, `pkag/SMTP_PASS`, `pkag/GOOGLE_PRIVATE_KEY`, `pkag/APPS_SCRIPT_SECRET`, …

App Runner membutuhkan **instance role** dengan izin membaca secret tersebut
(`secretsmanager:GetSecretValue`, dibatasi ke ARN `pkag/*`).

---

## 8a. Email lewat SMTP

Email tiket & kode MFA cadangan dikirim lewat server SMTP (`MAIL_DRIVER=smtp`).

| Penyedia | `SMTP_HOST` | `SMTP_PORT` / `SMTP_SECURE` | Catatan |
|---|---|---|---|
| Microsoft 365 | `smtp.office365.com` | 587 / false | Aktifkan *Authenticated SMTP* untuk mailbox pengirim |
| Google Workspace | `smtp.gmail.com` | 587 / false | Pakai *App Password* (butuh 2FA); batas ±2.000 email/hari |
| Amazon SES | `email-smtp.ap-southeast-1.amazonaws.com` | 587 / false | Buat *SMTP credentials* di konsol SES, verifikasi domain, keluar dari sandbox |

- Port **25 diblokir** AWS untuk lalu lintas keluar — pakai 587 atau 465 (`SMTP_SECURE=true`).
- `MAIL_FROM` harus alamat yang diizinkan server SMTP (biasanya sama dengan `SMTP_USER`
  atau domain yang sudah diverifikasi). Pasang SPF/DKIM agar tidak masuk spam.
- Cek dengan mendaftar ke event uji; bila gagal, log App Runner menampilkan
  `Mailer: gagal mengirim (smtp)` beserta alasannya.

---

## 8b. Poster event di Google Cloud Storage

Poster event disimpan di bucket GCS (`POSTER_STORAGE=gcs`). Kredensial memakai service
account yang sama dengan Google Drive (`GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`).

1. Google Cloud Console → **Cloud Storage → Create bucket**
   - Nama: `pkag-event-files` (unik global) → isi `GCS_BUCKET`
   - Region: `asia-southeast1` (Singapura, dekat App Runner) atau `asia-southeast2` (Jakarta)
   - Access control: **Uniform**; matikan *Enforce public access prevention*
2. Bucket → **Permissions → Grant access**
   - `allUsers` → role **Storage Object Viewer** (poster tampil di halaman publik)
   - service account aplikasi → role **Storage Object Admin**
3. Isi env `POSTER_STORAGE=gcs`, `GCS_BUCKET=pkag-event-files`.
   `GCS_PUBLIC_URL` opsional (bawaan `https://storage.googleapis.com/<bucket>`).

Poster lama yang masih di Cloudinary **tetap tampil** (URL-nya tidak berubah). Saat poster
diganti/event dihapus, file lama di Cloudinary hanya ikut dihapus bila `CLOUDINARY_*` masih diisi.

---

## 9. Buat service App Runner

Konsol **App Runner → Create service**:

1. **Source**: Container registry → Amazon ECR → `pkag-event:latest`.
   Deployment trigger: *Automatic* (deploy ulang tiap push tag `latest`) atau *Manual*.
   ECR access role: biarkan konsol membuatkan.
2. **Service settings**
   - Port: **8080**
   - CPU/Memory: **1 vCPU / 2 GB**
   - Environment variables: nilai non-rahasia dari §4 sebagai *Plain text*; nilai rahasia
     sebagai *Secrets Manager* (pilih ARN dari §8)
   - Instance role: role dari §8
3. **Auto scaling**: min 1, max 3–5 (sesuai trafik acara)
4. **Health check**: HTTP, path **`/health`**
5. **Networking**: Outgoing traffic → **Custom VPC** → buat VPC connector
   (private subnet §5, security group `pkag-apprunner-sg`)
6. Create & deploy. Saat status **Running**, buka URL default `https://xxxx.awsapprunner.com`.

Cek log di tab **Logs → Application logs**; harus ada:

```
✅ Database initialized (PostgreSQL)
[ABSENSI] Database siap (...)
✅ Menyajikan frontend dari /app/frontend/dist
```

Buat admin pertama (bila tidak memindahkan data dari Turso) — jalankan sekali dari laptop yang
bisa menjangkau RDS, atau sementara lewat container:

```powershell
cd api
$env:DB_DRIVER="postgres"; $env:DATABASE_SSL="require"; $env:DATABASE_URL="postgres://..."
node scripts/create-admin.js admin "Administrator"
```

---

## 10. Pindahkan data dari Turso (sekali, saat cutover)

Skrip `api/scripts/migrate-to-postgres.js` menyalin **semua tabel** Event & Absensi,
mempertahankan ID, dan menyetel ulang sequence. Semuanya dalam satu transaksi: bila gagal,
target tetap kosong.

1. Umumkan jeda singkat (hindari pendaftaran baru selama migrasi).
2. Jalankan dari mesin yang bisa menjangkau **Turso** dan **RDS**:

```powershell
cd api
$env:SOURCE_TURSO_DATABASE_URL = "libsql://pkag-event-xxx.turso.io"
$env:SOURCE_TURSO_AUTH_TOKEN  = "<token turso>"
$env:DATABASE_URL = "postgres://pkag_app:...@ENDPOINT:5432/pkag"
$env:DATABASE_SSL = "require"
node scripts/migrate-to-postgres.js            # target harus kosong
# node scripts/migrate-to-postgres.js --replace  # kosongkan target lalu isi ulang
```

3. Baca laporan: kolom **Lewat** harus 0. Baris "kolom sumber TIDAK disalin" berarti
   database sumber punya kolom dari fitur yang belum ada di branch ini — merge fitur itu
   dulu, deploy sekali (agar kolomnya dibuat), lalu ulangi dengan `--replace`.
4. Login & cek data di URL App Runner.
5. Bila absensi memakai database Turso terpisah, isi juga
   `SOURCE_ABSENSI_TURSO_DATABASE_URL` / `SOURCE_ABSENSI_TURSO_AUTH_TOKEN`.

---

## 11. Domain sendiri

App Runner → service → **Custom domains → Link domain** → masukkan `event.domain-anda.id`
→ tambahkan record CNAME & validasi sertifikat yang ditampilkan ke DNS Anda.
Setelah aktif, perbarui `APP_URL`, `FRONTEND_URL`, `ALLOWED_ORIGINS`, lalu deploy ulang.

---

## 12. Rilis berikutnya

```powershell
git pull
docker build --platform linux/amd64 --build-arg BUILD_ID=$(git rev-parse --short HEAD) -t "${REPO}:latest" .
docker push "${REPO}:latest"      # auto-deploy bila trigger otomatis aktif
```

Perubahan skema (kolom baru) diterapkan otomatis saat container start.
Setiap deploy mengganti `BUILD_ID`, sehingga semua admin/anggota diminta login ulang
(perilaku yang sama dengan deploy Vercel).

---

## 13. Pemecahan masalah

| Gejala | Penyebab umum |
|---|---|
| Health check gagal, log `DATABASE_URL kosong` | Env/secret belum terpasang di App Runner |
| `connect ETIMEDOUT` ke RDS | VPC connector belum dipasang / `pkag-rds-sg` belum mengizinkan `pkag-apprunner-sg` |
| `self-signed certificate` / SSL error | `DATABASE_SSL` harus `verify` (RDS) atau `disable` (Postgres lokal) |
| `password authentication failed` | Password di `DATABASE_URL` belum di-URL-encode |
| Email/upload gagal, DB jalan | Subnet VPC connector tidak punya rute ke NAT Gateway |
| `too many connections` | Turunkan `DATABASE_POOL_MAX` atau naikkan kelas RDS (koneksi = instance × pool) |

---

## 14. Yang belum termasuk di branch ini

- **File form & galeri** masih lewat Google Apps Script + Drive (poster sudah ke GCS).
- **Kompresi otomatis poster**: Cloudinary dulu mengompres gambar; GCS menyimpan file apa adanya
  (batas ukuran upload tetap berlaku). Kompres poster sebelum diunggah bila perlu.
- **CI/CD otomatis** (GitHub Actions build → ECR): langkah §7 masih manual.
- **Infrastructure as Code** (Terraform/CDK): resource dibuat lewat konsol.
