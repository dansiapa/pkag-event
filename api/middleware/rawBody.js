/**
 * Snapshot body ASLI sebelum middleware sanitasi (xss) mengubahnya.
 *
 * Sanitasi global menyandikan karakter seperti > menjadi &gt; dan menghapus
 * teks yang diawali <, yang merusak konten form (label, opsi dropdown,
 * jawaban pengguna). Modul form membaca req.rawBody agar menyimpan teks
 * persis seperti diketik — keamanan tetap terjaga karena React meng-escape
 * semua output saat render.
 */
export function snapshotRawBody(req, res, next) {
  if (req.body && typeof req.body === 'object') {
    try {
      req.rawBody = JSON.parse(JSON.stringify(req.body));
    } catch {
      req.rawBody = undefined;
    }
  }
  next();
}
