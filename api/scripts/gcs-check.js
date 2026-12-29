/**
 * Cek koneksi Google Cloud Storage untuk poster event:
 *
 *   node scripts/gcs-check.js
 *   docker compose exec app node scripts/gcs-check.js
 *
 * Langkah:
 *   1. Upload file kecil ke <GCS_BUCKET>/_check/...
 *   2. Buka URL publiknya (membuktikan bucket bisa dibaca publik)
 *   3. Hapus file uji
 *
 * Env: GCS_BUCKET, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY
 *      (atau GCS_SERVICE_ACCOUNT_EMAIL / GCS_PRIVATE_KEY), opsional GCS_PUBLIC_URL.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const { isGcsConfigured, uploadToGcs, deleteFromGcs } = await import('../utils/gcs.js');

console.log(`Bucket : ${process.env.GCS_BUCKET || '(kosong)'}`);
console.log(`Akun   : ${process.env.GCS_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '(kosong)'}`);
if (!isGcsConfigured()) {
  console.error('\n❌ GCS belum dikonfigurasi (GCS_BUCKET + kredensial service account).');
  process.exit(1);
}

const name = `_check/gcs-check-${Date.now()}.txt`;
const content = Buffer.from(`PKAG Event GCS check ${new Date().toISOString()}\n`);
let uploaded = false;
try {
  console.log('\n1) Upload file uji...');
  const { url } = await uploadToGcs(content, name, 'text/plain', { cacheControl: 'no-cache' });
  uploaded = true;
  console.log(`   ✅ ${url}`);

  console.log('2) Buka URL publik...');
  const res = await fetch(url, { cache: 'no-store' });
  if (res.ok && (await res.text()).startsWith('PKAG Event GCS check')) {
    console.log('   ✅ Bisa dibaca publik — poster akan tampil di halaman publik');
  } else {
    console.log(`   ⚠️  HTTP ${res.status} — bucket belum bisa dibaca publik.`);
    console.log('      Beri allUsers role "Storage Object Viewer" pada bucket (lihat deploy/aws/README.md §8b).');
  }
} catch (err) {
  console.error(`   ❌ ${err.message}`);
  if (err.status === 403) console.error('      Service account butuh role "Storage Object Admin" pada bucket ini.');
  if (err.status === 404) console.error('      Bucket tidak ditemukan — cek ejaan GCS_BUCKET.');
  process.exitCode = 1;
} finally {
  if (uploaded) {
    console.log('3) Hapus file uji...');
    try {
      await deleteFromGcs(name);
      console.log('   ✅ Terhapus');
    } catch (err) {
      console.error(`   ⚠️  Gagal menghapus ${name}: ${err.message}`);
    }
  }
}
