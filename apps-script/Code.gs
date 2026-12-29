/**
 * ============================================================
 *  JEMBATAN UPLOAD FORM PKAG EVENT  ->  GOOGLE DRIVE
 * ============================================================
 *  (untuk Gmail pribadi — file menjadi milik akun Anda sendiri)
 *
 *  CARA SETUP (sekali saja, ±5 menit):
 *  1. Buka https://script.google.com -> "New project"
 *  2. Ganti nama project, mis. "PKAG Upload Bridge"
 *  3. Hapus isi Code.gs, tempel SELURUH file ini
 *  3a. Project Settings (ikon gerigi) -> Script Properties -> tambahkan:
 *        ROOT_FOLDER_ID = <ID folder Google Drive tujuan>
 *        UPLOAD_SECRET  = <string acak min. 32 karakter, mis. openssl rand -hex 32>
 *      UPLOAD_SECRET HARUS sama dengan env APPS_SCRIPT_SECRET di backend.
 *      JANGAN menulis secret di file ini (file ini ada di repository).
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

// ==== KONFIGURASI: WAJIB dari Script Properties (tidak ada nilai di kode) ====
// ROOT_FOLDER_ID : folder Google Drive tujuan upload
// UPLOAD_SECRET  : secret HMAC tiket upload, sama dengan APPS_SCRIPT_SECRET di backend
const _props = PropertiesService.getScriptProperties();
const ROOT_FOLDER_ID = (_props.getProperty('ROOT_FOLDER_ID') || '').trim();
const UPLOAD_SECRET_RAW = (_props.getProperty('UPLOAD_SECRET') || '').trim();
// Secret terlalu pendek dianggap belum disetel.
const UPLOAD_SECRET = UPLOAD_SECRET_RAW.length >= 32 ? UPLOAD_SECRET_RAW : '';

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

    // ---- 4. Upload file: stempel waktu + nama file (sudah ber-prefix nama responden) ----
    const stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss');
    const safeName = String(ticket.n || 'file').replace(/[\\/:*?"<>|]/g, '_').slice(0, 150);
    const blob = Utilities.newBlob(bytes, ticket.m || 'application/octet-stream', stamp + '_' + safeName);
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
