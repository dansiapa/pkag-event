/**
 * Kompres video di browser — WebCodecs (cepat) + fallback MediaRecorder.
 *
 * Kenapa: file dikirim ke jembatan Apps Script sebagai base64 (naik ~37%) dan
 * Apps Script membatasi body POST ±50MB. Video asli dari HP (30-100MB) hampir
 * selalu gagal. Kompresi MediaRecorder berjalan REAL-TIME (video 2 menit =
 * 2 menit proses) sehingga terasa lambat; WebCodecs bisa 5-10x lebih cepat.
 *
 * Strategi:
 *  1. WebCodecs (VideoEncoder/VideoDecoder) bila tersedia -> encoding cepat.
 *  2. MediaRecorder (canvas realtime) -> fallback untuk browser lama.
 *
 * @returns {Promise<Blob>} Blob video terkompres (mp4 bila WebCodecs, webm bila fallback)
 */
export async function compressVideo(file, options = {}) {
  if (hasWebCodecs()) {
    try {
      return await compressWithWebCodecs(file, options);
    } catch (e) {
      // WebCodecs bisa gagal untuk codec/format tertentu (mis. audio ganjil)
      // -> jatuh ke MediaRecorder tanpa mengganggu pengguna
      console.warn('WebCodecs gagal, fallback ke MediaRecorder:', e?.message || e);
    }
  }
  return compressWithRecorder(file, options);
}

/** Apakah browser mendukung jalur cepat (WebCodecs + demuxer MP4 browser). */
export function hasWebCodecs() {
  return typeof window !== 'undefined'
    && typeof window.VideoEncoder === 'function'
    && typeof window.VideoDecoder === 'function'
    && typeof window.VideoFrame === 'function'
    && typeof window.EncodedVideoChunk === 'function';
}

/**
 * JALUR CEPAT — WebCodecs (tanpa library).
 * Video diputar di elemen tersembunyi, frame digambar ke canvas (resize),
 * lalu di-encode dengan VideoEncoder tanpa menunggu real-time sehingga
 * proses beberapa kali lebih cepat daripada MediaRecorder.
 * Catatan: jalur ini menghasilkan video tanpa audio.
 */
/**
 * JALUR CEPAT — WebCodecs (tanpa library).
 * Video diputar di elemen tersembunyi, frame digambar ke canvas, lalu
 * di-encode dengan VideoEncoder tanpa menunggu real-time (beberapa kali
 * lebih cepat dari MediaRecorder). Hasil jalur ini tanpa audio.
 */
async function compressWithWebCodecs(file, options = {}) {
  const {
    maxWidth = 1280,
    maxHeight = 720,
    videoBitsPerSecond = 1200000,
    playbackRate = 2,
    onProgress = null,
  } = options;

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.muted = true;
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
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout-metadata')), 20000);
      video.onloadedmetadata = () => { clearTimeout(t); resolve(); };
      video.onerror = () => { clearTimeout(t); reject(new Error('video-error')); };
    });

    let width = video.videoWidth, height = video.videoHeight;
    if (!width || !height) throw new Error('invalid-dimensions');
    if (width > maxWidth) { height = Math.round((height * maxWidth) / width); width = maxWidth; }
    if (height > maxHeight) { width = Math.round((width * maxHeight) / height); height = maxHeight; }
    width -= width % 2;
    height -= height % 2;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    const candidates = ['vp8', 'vp09.00.10.08', 'avc1.42001f'];
    let codec = null;
    for (const c of candidates) {
      try {
        const res = await window.VideoEncoder.isConfigSupported({ codec: c, width, height, bitrate: videoBitsPerSecond });
        if (res?.supported) { codec = c; break; }
      } catch { /* coba kandidat berikut */ }
    }
    if (!codec) throw new Error('no-supported-codec');

    const encoded = [];
    let encoderError = null;
    const encoder = new window.VideoEncoder({
      output: (chunk) => encoded.push(chunk),
      error: (e) => { encoderError = e; },
    });
    encoder.configure({ codec, width, height, bitrate: videoBitsPerSecond, framerate: 24 });

    const duration = video.duration || 0;
    let frameIndex = 0;
    let stopped = false;

    const pump = () => {
      if (stopped || encoderError) return;
      try {
        ctx.drawImage(video, 0, 0, width, height);
        const ts = Math.round(video.currentTime * 1e6);
        const frame = new window.VideoFrame(canvas, { timestamp: ts });
        encoder.encode(frame, { keyFrame: frameIndex % 48 === 0 });
        frame.close();
        frameIndex++;
        if (onProgress && duration) {
          onProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
        }
      } catch { /* frame terlewat: lanjut */ }
      requestAnimationFrame(pump);
    };

    video.playbackRate = playbackRate;
    await video.play();
    requestAnimationFrame(pump);

    await new Promise((resolve, reject) => {
      const guard = setTimeout(() => reject(new Error('timeout-encode')), Math.max(120000, (duration + 30) * 1000));
      video.onended = () => { clearTimeout(guard); resolve(); };
    });

    stopped = true;
    await encoder.flush();
    encoder.close();
    if (encoderError) throw encoderError;
    if (!encoded.length) throw new Error('empty-encode');

    const blob = muxToWebM(encoded, width, height, codec);
    if (!blob || !blob.size) throw new Error('empty-result');
    if (onProgress) onProgress(100);
    return blob;
  } finally {
    cleanup();
  }
}

/**
 * Muxer WebM ringan: membungkus hasil VideoEncoder menjadi file .webm yang
 * bisa diputar & diunggah. Ditulis sendiri agar tidak menambah dependensi.
 */
function muxToWebM(chunks, width, height, codec) {
  const vint = (n) => {
    let length = 1;
    while (n >= (2 ** (7 * length)) - 1) length++;
    const out = [];
    for (let i = length - 1; i >= 0; i--) {
      out.push((i === 0 ? (1 << (8 - length)) : 0) | ((n >> (8 * i)) & 0xff));
    }
    return out;
  };
  const el = (id, payload) => [...id, ...vint(payload.length), ...payload];
  const str = (s) => [...s].map(c => c.charCodeAt(0));
  const uintBytes = (v) => {
    const a = [];
    do { a.unshift(v & 0xff); v = Math.floor(v / 256); } while (v > 0);
    return a;
  };

  const EBML = [0x1a, 0x45, 0xdf, 0xa3];
  const SEGMENT = [0x18, 0x53, 0x80, 0x67];

  const header = el(EBML, [
    ...el([0x42, 0x86], [1]),             // EBMLVersion
    ...el([0x42, 0xf7], [1]),             // EBMLReadVersion
    ...el([0x42, 0xf2], [4]),             // EBMLMaxIDLength
    ...el([0x42, 0xf3], [8]),             // EBMLMaxSizeLength
    ...el([0x42, 0x82], str('webm')),     // DocType
  ]);

  const info = el([0x15, 0x49, 0xa9, 0x66], [
    ...el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]), // TimecodeScale 1ms
    ...el([0x4d, 0x80], str('pkag')),              // MuxingApp
  ]);

  const codecId = codec && codec.startsWith('avc') ? 'V_MPEG4/ISO/AVC' : 'V_VP9';
  const tracks = el([0x16, 0x54, 0xae, 0x6b], el([0xae], [
    ...el([0xd7], [1]),                            // TrackNumber
    ...el([0x73, 0xc5], [1]),                      // TrackUID
    ...el([0x83], [1]),                            // TrackType = video
    ...el([0x86], str(codecId)),                   // CodecID
    ...el([0xe0], [                                // Video
      ...el([0xb0], uintBytes(width)),             // PixelWidth
      ...el([0xba], uintBytes(height)),            // PixelHeight
    ]),
  ]));

  const blocks = [];
  for (const c of chunks) {
    const data = new Uint8Array(c.byteLength);
    c.copyTo(data);
    const rel = Math.max(0, Math.min(32767, Math.round((c.timestamp || 0) / 1000)));
    blocks.push(...el([0xa3], [1, (rel >> 8) & 0xff, rel & 0xff, 0x80, ...data])); // SimpleBlock
  }

  const cluster = el([0x1f, 0x43, 0xb6, 0x75], blocks);
  const segment = el(SEGMENT, [...info, ...tracks, ...cluster]);
  return new Blob([new Uint8Array([...header, ...segment])], { type: 'video/webm' });
}

/**
 * FALLBACK — MediaRecorder (canvas realtime).
 * Dipakai bila WebCodecs tidak tersedia/gagal. Audio asli ikut direkam bila ada.
 */
export async function compressWithRecorder(file, options = {}) {
  const {
    maxWidth = 1280,
    maxHeight = 720,
    videoBitsPerSecond = 1200000, // ~1.2 Mbps (cukup untuk dokumentasi kegiatan)
    audioBitsPerSecond = 96000,
    playbackRate = 2,     // percepat pembacaan frame (video muted)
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
  video.muted = true;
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
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout-metadata')), 20000);
      video.onloadedmetadata = () => { clearTimeout(t); resolve(); };
      video.onerror = () => { clearTimeout(t); reject(new Error('video-error')); };
    });

    let width = video.videoWidth, height = video.videoHeight;
    if (!width || !height) throw new Error('invalid-dimensions');
    if (width > maxWidth) { height = Math.round((height * maxWidth) / width); width = maxWidth; }
    if (height > maxHeight) { width = Math.round((width * maxHeight) / height); height = maxHeight; }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const draw = () => ctx.drawImage(video, 0, 0, width, height);
    const stream = canvas.captureStream(24);
    const videoTrack = stream.getVideoTracks()[0];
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

    const duration = video.duration || 0;
    const reportProgress = () => {
      if (!onProgress || !duration) return;
      onProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
    };
    video.ontimeupdate = reportProgress;

    recorder.start(1000);
    draw();
    video.currentTime = 0;
    await video.play();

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


/**
 * Kompres video dengan output yang dipaksa ke MP4 (video/mp4).
 *
 * Strategi:
 *  1. Coba MediaRecorder dengan type video/mp4 (bila browser support).
 *  2. Bila tidak didukung, fungsi ini akan melempar error supaya pemanggil
 *     tidak menggunakan output webm. Opsi lain: lewati kompresi dan pakai
 *     file asli (yang sudah divalidasi bertipe video/mp4).
 *
 * Catatan: output tanpa audio umumnya tetap bisa diputar di banyak player,
 *         dan lebih kecil. Audio hanya akan disertakan bila stream berhasil
 *         membawa audio track.
 */
export async function compressVideoToMp4(file, options = {}) {
  const {
    maxWidth = 1280,
    maxHeight = 720,
    videoBitsPerSecond = 1200000,
    audioBitsPerSecond = 96000,
    playbackRate = 2,
    onProgress = null,
  } = options;

  if (typeof HTMLCanvasElement === 'undefined' ||
      !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('unsupported');
  }

  // Prioritaskan mime type mp4 bila didukung. Chrome/Edge umumnya support
  // 'video/mp4;codecs=h264,aac' atau 'video/mp4;codecs=h264'.
  const candidates = [
    'video/mp4;codecs=h264,aac',
    'video/mp4;codecs=h264',
    'video/mp4',
  ];
  let mimeType = null;
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) {
      mimeType = m;
      break;
    }
  }
  if (!mimeType) {
    throw new Error('mp4-recorder-not-supported');
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.muted = true;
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
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout-metadata')), 20000);
      video.onloadedmetadata = () => { clearTimeout(t); resolve(); };
      video.onerror = () => { clearTimeout(t); reject(new Error('video-error')); };
    });

    let width = video.videoWidth, height = video.videoHeight;
    if (!width || !height) throw new Error('invalid-dimensions');
    if (width > maxWidth) { height = Math.round((height * maxWidth) / width); width = maxWidth; }
    if (height > maxHeight) { width = Math.round((width * maxHeight) / height); height = maxHeight; }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const draw = () => ctx.drawImage(video, 0, 0, width, height);
    const stream = canvas.captureStream(24);
    const videoTrack = stream.getVideoTracks()[0];
    try {
      const tmpStream = video.captureStream ? video.captureStream() : null;
      const audioTrack = tmpStream?.getAudioTracks?.()[0];
      if (audioTrack) stream.addTrack(audioTrack);
    } catch { /* video tanpa audio tetap jalan */ }

    const chunks = [];
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond,
      audioBitsPerSecond,
    });
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

    const finished = new Promise((resolve) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType.startsWith('video/mp4') ? 'video/mp4' : 'video/webm' });
        resolve(blob);
      };
    });

    const duration = video.duration || 0;
    const reportProgress = () => {
      if (!onProgress || !duration) return;
      onProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
    };
    video.ontimeupdate = reportProgress;

    recorder.start(1000);
    draw();
    video.currentTime = 0;
    await video.play();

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

/**
 * Deteksi apakah browser mendukung rekaman MediaRecorder ke MP4.
 */
export function hasMp4MediaRecorder() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return false;
  }
  const candidates = [
    'video/mp4;codecs=h264,aac',
    'video/mp4;codecs=h264',
    'video/mp4',
  ];
  return candidates.some(m => MediaRecorder.isTypeSupported(m));
}

