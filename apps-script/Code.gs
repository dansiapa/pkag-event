/**
 * ============================================================
 *  JEMBATAN UPLOAD FORM PKAG EVENT  ->  GOOGLE DRIVE
 * ============================================================
 *  (untuk Gmail pribadi — file menjadi milik akun Anda sendiri)
 *
 *  CARA SETUP (sekali saja, ±3 menit — konfigurasi SUDAH hardcoded):
 *  1. Buka https://script.google.com -> "New project"
 *  2. Ganti nama project, mis. "PKAG Upload Bridge"
 *  3. Hapus isi Code.gs, tempel SELURUH file ini
 *     (folder tujuan & secret sudah tertulis di bawah — tidak perlu
 *      mengisi Script Properties lagi)
 *  4. Klik "Deploy" -> "New deployment" -> pilih jenis "Web app":
 *        - Execute as  : Me (akun Anda)
 *        - Who has access : Anyone   <- WAJIB, agar bisa dipanggil browser
 *  5. Klik "Deploy" -> izinkan akses (Authorize) -> salin "Web app URL"
 *  6. Isi URL tersebut ke backend: env APPS_SCRIPT_UPLOAD_URL=<Web app URL>
 *     (atau minta di-hardcode ke api/config.js)
 *
 *  CATATAN:
 *  - Maksimum ukuran file ±30MB (dikirim base64 lewat POST).
 *  - Sub-folder dibuat otomatis per nama pertanyaan (kolom) form.
 *  - Verifikasi ulang oleh backend (via service account) bersifat opsional;
 *    script ini sendiri sudah memvalidasi tiket HMAC + ukuran file.
 * ============================================================
 */

// ==== KONFIGURASI (SUDAH HARDCODE — tidak perlu isi Script Properties) ====
// Folder tujuan: "Talent Natal Astra 2026"
const DEFAULT_ROOT_FOLDER_ID = '1dMFMLRMvgY8vrjMZGAjTMa18PrODNOrn';
// Secret tiket upload — HARUS sama dengan APPS_SCRIPT_SECRET di backend
const DEFAULT_UPLOAD_SECRET = '6e3af8f03fef176872eb9c2562ba7a5c0ad605ee5814db6a1e03c01f4190fe00';

// (Opsional) bila suatu saat ingin ubah tanpa edit kode, isi Script Properties
const _props = PropertiesService.getScriptProperties();
const ROOT_FOLDER_ID = _props.getProperty('ROOT_FOLDER_ID') || DEFAULT_ROOT_FOLDER_ID;
const UPLOAD_SECRET = _props.getProperty('UPLOAD_SECRET') || DEFAULT_UPLOAD_SECRET;

/** Cek status: buka URL web app di browser -> harus tampil JSON ok:true */
function doGet() {
  return json_({
    ok: true,
    service: 'pkag-form-upload',
    ready: Boolean(ROOT_FOLDER_ID && UPLOAD_SECRET),
  });
}

/**
 * POST dipanggil browser dengan FormData:
 *   ticket   : base64(payload).base64(hmac)  -> dari backend /api/forms/uploads/init
 *   file_b64 : isi file dalam base64 (boleh dengan prefix data URL)
 */
function doPost(e) {
  try {
    if (!ROOT_FOLDER_ID || !UPLOAD_SECRET) {
      return json_({ ok: false, error: 'Script belum disetel: isi ROOT_FOLDER_ID & UPLOAD_SECRET di Project Settings' });
    }
    const p = (e && e.parameter) || {};
    if (!p.ticket || !p.file_b64) {
      return json_({ ok: false, error: 'Parameter kurang (ticket / file_b64)' });
    }

    // ---- 1. Verifikasi tiket (HMAC-SHA256, harus sama dengan backend) ----
    const parts = String(p.ticket).split('.');
    if (parts.length !== 2) return json_({ ok: false, error: 'Tiket tidak valid' });
    const payloadB64 = parts[0];
    const sigB64 = parts[1];
    const expectedSig = Utilities.base64Encode(
      Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, payloadB64, UPLOAD_SECRET)
    );
    if (!timingSafeEqualBytes_(b64ToBytes_(sigB64), b64ToBytes_(expectedSig))) {
      return json_({ ok: false, error: 'Signature tiket salah' });
    }
    const ticket = JSON.parse(Utilities.newBlob(Utilities.base64Decode(payloadB64)).getDataAsString('UTF-8'));
    if (!ticket.e || Date.now() > Number(ticket.e)) {
      return json_({ ok: false, error: 'Tiket kedaluwarsa. Muat ulang halaman form lalu coba lagi.' });
    }

    // ---- 2. Decode file & cocokkan ukuran ----
    const raw = String(p.file_b64).replace(/^data:[^;]+;base64,/, '');
    const bytes = Utilities.base64Decode(raw);
    if (Number(ticket.z) && bytes.length !== Number(ticket.z)) {
      return json_({ ok: false, error: 'Ukuran file tidak sesuai tiket (' + bytes.length + ' != ' + ticket.z + ')' });
    }

    // ---- 3. Sub-folder per nama kolom/pertanyaan (buat bila belum ada) ----
    const root = DriveApp.getFolderById(ROOT_FOLDER_ID);
    const sub = findOrCreateFolder_(root, String(ticket.s || 'Upload'));

    // ---- 4. Upload file: stempel waktu + prefix NAMA RESPONDEN ----
    const stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss');
    const who = String(ticket.u || '').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_').slice(0, 60);
    const safeName = String(ticket.n || 'file').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
    const blob = Utilities.newBlob(bytes, ticket.m || 'application/octet-stream', stamp + (who ? '_' + who : '') + '_' + safeName);
    const file = sub.createFile(blob);

    return json_({
      ok: true,
      drive_file_id: file.getId(),
      name: file.getName(),
      mime_type: file.getMimeType(),
      size: bytes.length,
      view_link: file.getUrl(),
      subfolder: sub.getName(),
    });
  } catch (err) {
    return json_({ ok: false, error: 'Apps Script error: ' + (err && err.message ? err.message : String(err)) });
  }
}

/** Cari folder bernama `name` di dalam `parent`; buat bila belum ada. */
function findOrCreateFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function b64ToBytes_(b64) {
  return Utilities.base64Decode(b64);
}

function timingSafeEqualBytes_(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ^ b[i]);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
