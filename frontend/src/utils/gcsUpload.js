/**
 * Unggah file LANGSUNG ke Google Cloud Storage lewat signed URL (PUT).
 *
 * `target` berasal dari backend (/forms/uploads/init atau /gallery/upload/init)
 * dengan method 'gcs': { upload_url, headers, object }. Header WAJIB dikirim
 * persis seperti dari backend karena ikut ditandatangani.
 *
 * File dikirim apa adanya (bukan base64), jadi lebih cepat & hemat kuota.
 */
export function putToSignedUrl(file, target, onProgress) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('File tidak valid atau sudah dihapus. Pilih ulang file-nya.'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', target.upload_url);
    Object.entries(target.headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 90));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve({ object: target.object });
      // 403 biasanya URL kedaluwarsa / header tidak cocok -> pemanggil minta URL baru
      reject(new Error(xhr.status === 403 ? 'Izin upload kedaluwarsa' : `Upload gagal (HTTP ${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Koneksi ke penyimpanan gagal'));
    xhr.send(file);
  });
}
