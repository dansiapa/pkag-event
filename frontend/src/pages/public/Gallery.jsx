import { useState, useEffect } from 'react';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { Loading } from '../../components/ui';
import api from '../../utils/api';

export default function Gallery() {
  const [images, setImages] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(null);

  useEffect(() => {
    Promise.all([api.get('/gallery'), api.get('/settings')])
      .then(([g, s]) => {
        setImages(g.data.data || []);
        setSettings(s.data.data || {});
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="min-h-screen bg-[#f5f5f5] flex items-center justify-center"><Loading size="lg" /></div>;

  return (
    <div className="min-h-screen bg-[#f5f5f5]">
      <Navbar settings={settings} />
      
      {/* Header */}
      <section className="bg-[#002B5C] py-12">
        <div className="max-w-6xl mx-auto px-4 text-center">
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">Galeri Kegiatan</h1>
          <p className="text-white/70 max-w-xl mx-auto">Momen-momen berharga dari event kami</p>
        </div>
      </section>

      {/* Gallery Grid */}
      <section className="py-12">
        <div className="max-w-6xl mx-auto px-4">
          {images.length === 0 ? (
            <div className="text-center py-20 bg-white rounded-lg">
              <p className="text-gray-500">Belum ada foto di galeri</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {images.map((img) => (
                <div 
                  key={img.id} 
                  className="aspect-square bg-white rounded-lg overflow-hidden shadow-sm cursor-pointer hover:shadow-lg transition-all duration-300 hover:-translate-y-1"
                  onClick={() => setSelectedImage(img)}
                >
                  <img 
                    src={img.image_url} 
                    alt={img.caption || 'Gallery image'} 
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Lightbox */}
      {selectedImage && (
        <div 
          className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-4xl w-full">
            <img 
              src={selectedImage.image_url} 
              alt={selectedImage.caption || ''}
              className="w-full h-auto max-h-[80vh] object-contain rounded-lg"
            />
            {selectedImage.caption && (
              <p className="text-white text-center mt-4">{selectedImage.caption}</p>
            )}
          </div>
        </div>
      )}
      
      <Footer settings={settings} />
    </div>
  );
}
