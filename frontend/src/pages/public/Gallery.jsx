import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { GalleryGrid } from '../../components/GalleryGrid';
import { Loading, Button } from '../../components/ui';
import { ArrowLeftIcon, ImageIcon } from '../../components/icons';
import api from '../../utils/api';

/**
 * Halaman Galeri lengkap.
 *
 * Halaman depan (/beranda) hanya menampilkan 10 foto + kartu "+N" yang
 * mengarahkan ke sini. Halaman ini menampilkan seluruh koleksi.
 * Foto diambil langsung dari CDN Google (lh3), tanpa melewati server.
 */
export default function Gallery() {
  const { language, t } = useLanguageStore();
  const [images, setImages] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/gallery'), api.get('/settings')])
      .then(([g, s]) => {
        setImages(g.data.data || []);
        setSettings(s.data.data || {});
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  // Judul tab mengikuti pengaturan, sama seperti halaman utama.
  useEffect(() => {
    const val = settings.browser_title || settings.site_name;
    const title = typeof val === 'string' ? val : val?.[language] || val?.id || val?.en;
    if (title) document.title = `${title} - ${t('gallery.title')}`;
  }, [settings, language, t]);

  if (loading) {
    return <div className="min-h-screen bg-[#f5f5f5] flex items-center justify-center"><Loading size="lg" /></div>;
  }

  return (
    <div className="min-h-screen bg-[#f5f5f5]">
      <Navbar settings={settings} />

      {/* Header - warna & tipografi sama dengan halaman utama */}
      <section className="relative bg-[#002B5C] py-12 overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 text-center relative z-10">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-white/10 rounded-2xl mb-5">
            <ImageIcon className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">{t('gallery.title')}</h1>
          <p className="text-white/70 max-w-xl mx-auto">
            {images.length > 0
              ? `${images.length} foto dari kegiatan kami`
              : 'Momen-momen berharga dari event kami'}
          </p>

          <div className="mt-7">
            <Link to="/">
              <Button variant="secondary" size="md">
                <ArrowLeftIcon className="w-4 h-4 mr-2" />
                Kembali ke Beranda
              </Button>
            </Link>
          </div>
        </div>

        {/* Wave divider - sama seperti hero halaman utama */}
        <div className="absolute -bottom-px left-0 right-0 leading-none">
          <svg className="block w-full" viewBox="0 0 1440 60" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M0 60V30C240 50 480 60 720 50C960 40 1200 10 1440 30V60H0Z" fill="#f5f5f5" />
          </svg>
        </div>
      </section>

      {/* Grid */}
      <section className="py-16 pt-20">
        <div className="max-w-6xl mx-auto px-4">
          {error ? (
            <div className="text-center py-16 bg-white rounded-2xl shadow-sm">
              <p className="text-gray-500">Gagal memuat galeri. Coba muat ulang halaman.</p>
            </div>
          ) : images.length === 0 ? (
            <div className="text-center py-20 bg-white rounded-2xl shadow-sm">
              <ImageIcon className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">{t('gallery.empty')}</p>
            </div>
          ) : (
            <GalleryGrid images={images} lang={language} />
          )}
        </div>
      </section>

      <Footer settings={settings} />
    </div>
  );
}
