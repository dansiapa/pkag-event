import { useState } from 'react';
import { XIcon, ZoomInIcon } from './icons';

export function Gallery({ images, lang = 'id' }) {
  const [selectedImage, setSelectedImage] = useState(null);
  
  if (!images || images.length === 0) {
    return null;
  }
  
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {images.map((image) => (
          <div
            key={image.id}
            onClick={() => setSelectedImage(image)}
            className="relative aspect-square rounded-2xl overflow-hidden cursor-pointer group hover:scale-[1.02] transition-transform"
          >
            <img
              src={image.image_path}
              alt={lang === 'id' ? image.title_id : image.title_en}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
              <div className="absolute bottom-0 left-0 right-0 p-4">
                <p className="text-white font-medium truncate">
                  {lang === 'id' ? image.title_id : image.title_en}
                </p>
              </div>
              <div className="absolute top-4 right-4">
                <ZoomInIcon className="w-6 h-6 text-white" />
              </div>
            </div>
          </div>
        ))}
      </div>
      
      {/* Lightbox */}
      {selectedImage && (
        <div
          onClick={() => setSelectedImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-in fade-in"
        >
          <button
            onClick={() => setSelectedImage(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          >
            <XIcon className="w-6 h-6 text-white" />
          </button>
          
          <img
            src={selectedImage.image_path}
            alt={lang === 'id' ? selectedImage.title_id : selectedImage.title_en}
            className="max-w-full max-h-[85vh] object-contain rounded-lg animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          />
          
          {(selectedImage.title_id || selectedImage.title_en) && (
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 text-center animate-in slide-in-from-bottom-4">
              <h3 className="text-white text-xl font-semibold">
                {lang === 'id' ? selectedImage.title_id : selectedImage.title_en}
              </h3>
              {(selectedImage.description_id || selectedImage.description_en) && (
                <p className="text-white/70 mt-1">
                  {lang === 'id' ? selectedImage.description_id : selectedImage.description_en}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
