/**
 * Cek koneksi Google Cloud Storage (poster, galeri, lampiran form):
 *
 *   node scripts/gcs-check.js
 *   docker compose exec app node scripts/gcs-check.js
 *
 * Langkah:
 *   1. Upload file kecil ke <GCS_BUCKET>/_check/...
 *   2. Buka URL publiknya (membuktikan bucket bisa dibaca publik)
 *   3. Hapus file uji
 *   4. Signed URL: PUT ke bucket lampiran (GCS_UPLOAD_BUCKET / GCS_BUCKET),
 *      baca lewat signed GET, pastikan bucket privat tidak bisa dibuka publik
 *   5. CORS: preflight PUT dari FRONTEND_URL ke kedua bucket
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

const { isGcsConfigured, uploadToGcs, deleteFromGcs, createSignedUrl, gcsBucket } = await import('../utils/gcs.js');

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

// ---- 4. Signed URL (upload langsung dari browser) ----
const upBucket = gcsBucket('upload');
const upName = `_check/signed-${Date.now()}.txt`;
const body = 'PKAG signed URL check';
let signedUploaded = false;
try {
  console.log(`4) Signed URL di bucket lampiran "${upBucket}"...`);
  const headers = { 'Content-Type': 'text/plain', 'Cache-Control': 'private, max-age=0' };
  const put = await fetch(createSignedUrl({ method: 'PUT', name: upName, bucketName: upBucket, headers }), { method: 'PUT', headers, body });
  if (!put.ok) throw Object.assign(new Error(`PUT HTTP ${put.status}: ${(await put.text()).slice(0, 200)}`), { status: put.status });
  signedUploaded = true;
  console.log('   ✅ Upload lewat signed URL berhasil');
  const get = await fetch(createSignedUrl({ method: 'GET', name: upName, bucketName: upBucket }), { cache: 'no-store' });
  console.log(get.ok && (await get.text()) === body ? '   ✅ Baca lewat signed URL berhasil' : `   ⚠️  Signed GET HTTP ${get.status}`);
  const pub = await fetch(`https://storage.googleapis.com/${upBucket}/${upName}`, { cache: 'no-store' });
  if (pub.ok) {
    console.log(upBucket === gcsBucket('public')
      ? '   ⚠️  Lampiran form ada di bucket PUBLIK. Disarankan isi GCS_UPLOAD_BUCKET dengan bucket privat (README §8b).'
      : '   ⚠️  Bucket lampiran bisa dibaca publik! Cabut akses allUsers pada bucket ini.');
  } else {
    console.log('   ✅ Bucket lampiran tidak bisa dibuka publik');
  }
} catch (err) {
  console.error(`   ❌ ${err.message}`);
  if (err.status === 403) console.error('      Service account butuh role "Storage Object Admin" pada bucket lampiran.');
  process.exitCode = 1;
} finally {
  if (signedUploaded) {
    try { await deleteFromGcs(upName, upBucket); } catch (err) { console.error(`   ⚠️  Gagal menghapus ${upName}: ${err.message}`); }
  }
}

// ---- 5. CORS untuk upload dari browser ----
const origin = (process.env.FRONTEND_URL || '').split(',')[0].trim().replace(/\/+$/, '');
if (!origin) {
  console.log('5) CORS: FRONTEND_URL kosong, dilewati.');
} else {
  console.log(`5) CORS untuk ${origin}...`);
  for (const b of [...new Set([gcsBucket('public'), upBucket])]) {
    try {
      const r = await fetch(`https://storage.googleapis.com/${b}/_check/cors`, {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type,cache-control' },
      });
      const allow = r.headers.get('access-control-allow-origin');
      console.log(allow === origin || allow === '*'
        ? `   ✅ ${b}: PUT dari browser diizinkan`
        : `   ⚠️  ${b}: CORS belum dipasang untuk ${origin} (lihat deploy/aws/gcs-cors.json)`);
    } catch (err) {
      console.log(`   ⚠️  ${b}: ${err.message}`);
    }
  }
}
