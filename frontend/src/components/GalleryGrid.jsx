/**
 * Grid foto galeri publik.
 *
 * Dipakai di dua tempat dengan perilaku berbeda lewat prop `limit`:
 *  - Halaman depan (`limit`): hanya 10 foto. Sisanya disembunyikan dan
 *   digantikan satu kartu "+N" yang mengarahkan ke halaman /gallery.
 *  - Halaman galeri (`limit` null): semua foto, tanpa kartu "+N".
 *
 * Foto diambil langsung dari CDN Google (lh3) sehingga tidak memakai
 * bandwidth server. `image_path` = thumbnail (ringan untuk grid),
 * `image_full` = ukuran penuh (dipakai di lightbox).
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { XIcon, ZoomInIcon, PlusIcon } from './icons';

export function GalleryGrid({ images = [], lang = 'id', limit = null }) {
  const [selected, setSelected] = useState(null);
  const [index, setIndex] = useState(0);

  if (!images.length) return null;

  const total = images.length;
  const shown = limit && images.length > limit ? images.slice(0, limit) : images;
  const hidden = total - shown.length;

  const t = (item) => (lang === 'id' ? item.title_id : item.title_en) || '';

  const openAt = (i) => { setIndex(i); setSelected(shown[i]); };
  const step = (dir) => {
    const next = (index + dir + shown.length) % shown.length;
    openAt(next);
  };

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {shown.map((image, i) => (
          <button
            type="button"
            key={image.id}
            onClick={() => openAt(i)}
            className="relative aspect-square rounded-2xl overflow-hidden cursor-pointer group hover:scale-[1.02] transition-transform bg-white"
          >
            <img
              src={image.image_path || image.image_full}
              alt={t(image) || 'Foto galeri'}
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
              {t(image) && (
                <div className="absolute bottom-0 left-0 right-0 p-4">
                  <p className="text-white font-medium truncate">{t(image)}</p>
                </div>
              )}
              <div className="absolute top-4 right-4">
                <ZoomInIcon className="w-6 h-6 text-white" />
              </div>
            </div>
          </button>
        ))}

        {/* Kartu "+N": sisa foto disembunyikan, klik untuk lihat semua. */}
        {hidden > 0 && (
          <Link
            to="/gallery"
            aria-label={`Lihat semua ${total} foto galeri`}
            className="relative aspect-square rounded-2xl overflow-hidden bg-[#002B5C] text-white flex flex-col items-center justify-center gap-1 group hover:bg-[#003d7a] transition-colors cursor-pointer"
          >
            <PlusIcon className="w-10 h-10" />
            <span className="text-2xl font-bold leading-none">{hidden}</span>
            <span className="text-xs text-white/80">Lihat semua</span>
          </Link>
        )}
      </div>

      {/* Lightbox */}
      {selected && (
        <div
          onClick={() => setSelected(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-in fade-in"
        >
          <button
            onClick={() => setSelected(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
            aria-label="Tutup"
          >
            <XIcon className="w-6 h-6 text-white" />
          </button>

          {shown.length > 1 && (
            <>
              <button
                onClick={(e) => { e.stopPropagation(); step(-1); }}
                className="absolute left-2 md:left-6 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-2xl transition-colors"
                aria-label="Foto sebelumnya"
              >
                &#8249;
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); step(1); }}
                className="absolute right-2 md:right-6 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-2xl transition-colors"
                aria-label="Foto berikutnya"
              >
                &#8250;
              </button>
            </>
          )}

          <div className="relative max-w-5xl w-full flex flex-col items-center">
            <img
              src={selected.image_full || selected.image_path}
              alt={t(selected) || 'Foto galeri'}
              className="max-w-full max-h-[75vh] object-contain rounded-lg animate-in zoom-in-95"
              onClick={(e) => e.stopPropagation()}
            />
            {t(selected) && (
              <div className="mt-4 text-center">
                <h3 className="text-white text-xl font-semibold">{t(selected)}</h3>
                <p className="text-white/70 text-sm mt-1">
                  {(lang === 'id' ? selected.description_id : selected.description_en) || ''}
                </p>
                {shown.length > 1 && (
                  <p className="text-white/50 text-xs mt-2">{index + 1} / {shown.length}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default GalleryGrid;