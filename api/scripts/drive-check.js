/**
 * Script pengetes koneksi Google Drive (dijalankan manual):
 *   node scripts/drive-check.js
 *
 * Menguji berurutan:
 *   1. Auth service account (JWT -> access token)
 *   2. Akses folder tujuan (GOOGLE_DRIVE_FOLDER_ID)
 *   3. Cari/buat sub-folder "TEST"
 *   4. Buat sesi resumable upload + upload file kecil
 *   5. Verifikasi metadata file, lalu bersih-bersih (hapus file & folder TEST)
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Muat api/.env sederhana (tanpa dependensi dotenv)
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
let key = process.env.GOOGLE_PRIVATE_KEY || '';
if (key.includes('\\n')) key = key.replace(/\\n/g, '\n');
const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
const API = 'https://www.googleapis.com';

if (!email || !key || !folderId) {
  console.error('❌ Env belum lengkap: GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY / GOOGLE_DRIVE_FOLDER_ID');
  process.exit(1);
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({
    iss: email,
    scope: 'https://www.googleapis.com/auth/drive',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const input = `${header}.${claim}`;
  const sig = b64url(crypto.createSign('RSA-SHA256').update(input).sign(key));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${input}.${sig}`,
    }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error('Gagal mendapat access token: ' + JSON.stringify(data));
  return data.access_token;
}

async function main() {
  console.log('1/6 Meminta access token...');
  const token = await getAccessToken();
  const auth = { Authorization: `Bearer ${token}` };
  console.log('   ✅ Token didapat');

  console.log('2/6 Mengecek folder tujuan...');
  const folderRes = await fetch(`${API}/drive/v3/files/${folderId}?fields=id,name,mimeType&supportsAllDrives=true`, { headers: auth });
  if (!folderRes.ok) {
    const err = await folderRes.json().catch(() => ({}));
    if (folderRes.status === 404) {
      console.error('   ❌ 404: Folder tidak terlihat oleh service account.');
      console.error('      → Pastikan folder SUDAH di-share ke:', email, 'dengan role Editor.');
    } else {
      console.error('   ❌ Error:', JSON.stringify(err));
    }
    process.exit(1);
  }
  const folder = await folderRes.json();
  console.log(`   ✅ Folder OK: "${folder.name}" (${folder.id})`);

  console.log('3/6 Cari sub-folder "TEST"...');
  const q = `'${folderId}' in parents and name = 'TEST' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const searchRes = await fetch(`${API}/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`, { headers: auth });
  const search = await searchRes.json();
  let subId = search.files?.[0]?.id;
  if (subId) {
    console.log('   ✅ Folder TEST sudah ada:', subId);
  } else {
    const createRes = await fetch(`${API}/drive/v3/files?supportsAllDrives=true&fields=id,name`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'TEST', mimeType: 'application/vnd.google-apps.folder', parents: [folderId] }),
    });
    const created = await createRes.json();
    if (!createRes.ok) { console.error('   ❌ Gagal buat folder:', JSON.stringify(created)); process.exit(1); }
    subId = created.id;
    console.log('   ✅ Folder TEST dibuat:', subId);
  }

  console.log('4/6 Membuat sesi resumable upload...');
  const testBody = 'PKAG Drive check OK ' + Date.now();
  const initRes = await fetch(`${API}/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true`, {
    method: 'POST',
    headers: {
      ...auth,
      'Content-Type': 'application/json',
      'X-Upload-Content-Type': 'text/plain',
      'X-Upload-Content-Length': String(Buffer.byteLength(testBody)),
    },
    body: JSON.stringify({ name: 'drive-check-test.txt', parents: [subId] }),
  });
  if (!initRes.ok) { console.error('   ❌ Gagal buat sesi:', initRes.status, await initRes.text()); process.exit(1); }
  const uploadUrl = initRes.headers.get('location');
  console.log('   ✅ Sesi dibuat');

  console.log('5/6 Upload file kecil langsung ke Google...');
  const putRes = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: testBody });
  const uploaded = await putRes.json().catch(() => ({}));
  if (!putRes.ok) { console.error('   ❌ Upload gagal:', putRes.status, JSON.stringify(uploaded)); process.exit(1); }
  console.log(`   ✅ File terupload: ${uploaded.name} (id: ${uploaded.id}, size: ${uploaded.size})`);

  console.log('6/6 Verifikasi metadata + bersih-bersih...');
  const metaRes = await fetch(`${API}/drive/v3/files/${uploaded.id}?fields=id,name,size,parents,webViewLink&supportsAllDrives=true`, { headers: auth });
  const meta = await metaRes.json();
  console.log('   ✅ Metadata:', JSON.stringify({ name: meta.name, size: meta.size, parents: meta.parents, link: meta.webViewLink }));
  await fetch(`${API}/drive/v3/files/${uploaded.id}?supportsAllDrives=true`, { method: 'DELETE', headers: auth });
  await fetch(`${API}/drive/v3/files/${subId}?supportsAllDrives=true`, { method: 'DELETE', headers: auth });
  console.log('   🧹 File uji & folder TEST dihapus');

  console.log('\n🎉 SEMUA TES LOLOS — Google Drive siap dipakai!');
}

main().catch((e) => { console.error('❌', e.message); process.exit(1); });
