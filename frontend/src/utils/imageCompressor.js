/**
 * Ganti ekstensi nama file agar cocok dengan MIME blob hasil kompresi.
 * Server menolak file bila ekstensi tidak sesuai content type
 * (mis. PNG tetap PNG setelah kompres, jangan dinamai .jpg).
 */
export function renameForType(name, mimeType) {
  const ext = { 'image/png': '.png', 'image/webp': '.webp' }[mimeType] || '.jpg';
  const base = String(name || 'image').replace(/\.[^.]+$/, '');
  return `${base}${ext}`;
}

/**
 * Compress image before upload
 * @param {File} file - Original image file
 * @param {object} options - Compression options
 * @returns {Promise<Blob>} Compressed image blob
 */
export async function compressImage(file, options = {}) {
  const {
    maxWidth = 1920,
    maxHeight = 1080,
    quality = 0.8,
    maxSizeMB = 4
  } = options;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      
      img.onload = () => {
        // Calculate new dimensions
        let { width, height } = img;
        
        if (width > maxWidth) {
          height = (height * maxWidth) / width;
          width = maxWidth;
        }
        
        if (height > maxHeight) {
          width = (width * maxHeight) / height;
          height = maxHeight;
        }
        
        // Create canvas and draw resized image
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        
        // Convert to blob with compression
        const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        
        const tryCompress = (q) => {
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                reject(new Error('Failed to compress image'));
                return;
              }
              
              const sizeMB = blob.size / (1024 * 1024);
              
              // If still too large and quality can be reduced
              if (sizeMB > maxSizeMB && q > 0.3) {
                tryCompress(q - 0.1);
              } else {
                resolve(blob);
              }
            },
            mimeType,
            q
          );
        };
        
        tryCompress(quality);
      };
      
      img.onerror = () => reject(new Error('Failed to load image'));
    };
    
    reader.onerror = () => reject(new Error('Failed to read file'));
  });
}
