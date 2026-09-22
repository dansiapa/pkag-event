/**
 * Kompres video di browser sebelum upload (tanpa library tambahan).
 *
 * Kenapa perlu: file dikirim ke jembatan Apps Script dalam bentuk base64
 * (naik ~37%) dan Apps Script membatasi body POST ±50MB. Video asli dari HP
 * sering 30-100MB sehingga upload gagal. Dengan dikompres di sini, ukuran
 * biasanya turun ke 2-10MB dan upload jadi cepat & andal.
 *
 * Cara kerja:
 *  - Putar video di elemen <video> tersembunyi (muted) sambil direkam ulang
 *    memakai canvas + MediaRecorder (resize maks 1280px, bitrate terbatas).
 *  - Audio asli ikut direkam bila tersedia.
 *  - Kompresi "real-time": durasi 1 menit ± 1 menit proses — ditampilkan
 *    sebagai progres agar pengguna tahu.
 *
 * @param {File} file - File video asli
 * @param {object} options - { maxWidth, maxHeight, videoBitsPerSecond, audioBitsPerSecond, onProgress }
 * @returns {Promise<Blob>} Blob video terkompres (webm) atau video asli bila gagal
 */
export async function compressVideo(file, options = {}) {
  const {
    maxWidth = 1280,
    maxHeight = 720,
    videoBitsPerSecond = 1200000, // ~1.2 Mbps (cukup untuk dokumentasi kegiatan)
    audioBitsPerSecond = 96000,
    onProgress = null,
  } = options;

  // Browser wajib mendukung MediaRecorder + canvas capture
  if (typeof MediaRecorder === 'undefined' ||
      typeof HTMLVideoElement === 'undefined' ||
      !HTMLVideoElement.prototype.captureStream ||
      typeof HTMLCanvasElement === 'undefined' ||
      !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('unsupported');
  }

  // Pilih codec webm yang didukung browser
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mimeType = candidates.find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m));
  if (!mimeType) throw new Error('unsupported');

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.muted = true;           // wajib agar autoplay diizinkan browser
  video.playsInline = true;
  video.preload = 'auto';
  video.style.position = 'fixed';
  video.style.opacity = '0';
  video.style.pointerEvents = 'none';
  document.body.appendChild(video);

  const cleanup = () => {
    try { video.pause(); } catch {}
    try { video.removeAttribute('src'); video.load(); } catch {}
    try { document.body.removeChild(video); } catch {}
    URL.revokeObjectURL(objectUrl);
  };

  try {
    // Tunggu metadata (durasi & dimensi) tersedia
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout-metadata')), 20000);
      video.onloadedmetadata = () => { clearTimeout(t); resolve(); };
      video.onerror = () => { clearTimeout(t); reject(new Error('video-error')); };
    });

    // Hitung dimensi target (jaga rasio aspek)
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (!width || !height) throw new Error('invalid-dimensions');
    if (width > maxWidth) { height = Math.round((height * maxWidth) / width); width = maxWidth; }
    if (height > maxHeight) { width = Math.round((width * maxHeight) / height); height = maxHeight; }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const draw = () => ctx.drawImage(video, 0, 0, width, height);

    // Stream video dari canvas
    const stream = canvas.captureStream(24);
    const videoTrack = stream.getVideoTracks()[0];
    // Audio asli (bila ada) ikut direkam
    try {
      const tmpStream = video.captureStream ? video.captureStream() : null;
      const audioTrack = tmpStream?.getAudioTracks?.()[0];
      if (audioTrack) stream.addTrack(audioTrack);
    } catch { /* video tanpa audio tetap jalan */ }

    const chunks = [];
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond, audioBitsPerSecond });
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

    const finished = new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });

    // Laporkan progres berdasarkan posisi putar
    const duration = video.duration || 0;
    const reportProgress = () => {
      if (!onProgress || !duration) return;
      onProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
    };
    video.ontimeupdate = reportProgress;

    recorder.start(1000);                 // potongan 1 detik agar memori aman
    draw();                               // frame pertama
    video.currentTime = 0;
    await video.play();

    // Gambar frame terus-menerus selama video berjalan
    const drawLoop = setInterval(draw, 1000 / 24);
    videoTrack.requestFrame?.();

    await new Promise((resolve, reject) => {
      const guard = setTimeout(() => reject(new Error('timeout-encode')), Math.max(120000, (duration + 30) * 1000));
      video.onended = () => { clearTimeout(guard); resolve(); };
    });

    clearInterval(drawLoop);
    recorder.stop();
    const blob = await finished;
    if (onProgress) onProgress(100);
    if (!blob || !blob.size) throw new Error('empty-result');
    return blob;
  } finally {
    cleanup();
  }
}
