import { useState, useEffect } from 'react';
import { ArrowRightIcon, XIcon, ClockIcon } from '../../components/icons';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { EventCard } from '../../components/EventCard';
import { Button, Loading } from '../../components/ui';
import { SnowfallAnimation, ConfettiAnimation, FireworksAnimation } from '../../components/ThemeAnimations';
import { themePresets, defaultColors } from '../../components/ThemeConfig';
import api from '../../utils/api';

export default function Landing() {
  const { language, t } = useLanguageStore();
  const [events, setEvents] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(null);
  const [countdown, setCountdown] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  useEffect(() => {
    Promise.all([
      api.get('/events'), 
      api.get('/settings'), 
      api.get('/gallery')
    ])
      .then(([e, s, g]) => {
        setEvents(e.data.data || []);
        setSettings(s.data.data || {});
        setGallery(g.data.data || []);
      }).catch(console.error).finally(() => setLoading(false));
  }, []);

  // Get nearest upcoming event
  const upcomingEvent = events.find(e => new Date(e.event_date) > new Date());

  // Countdown timer
  useEffect(() => {
    if (!upcomingEvent) return;

    const calculateCountdown = () => {
      const now = new Date().getTime();
      const eventDate = new Date(upcomingEvent.event_date).getTime();
      const diff = eventDate - now;

      if (diff <= 0) {
        setCountdown({ days: 0, hours: 0, minutes: 0, seconds: 0 });
        return;
      }

      setCountdown({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
        minutes: Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)),
        seconds: Math.floor((diff % (1000 * 60)) / 1000)
      });
    };

    calculateCountdown();
    const timer = setInterval(calculateCountdown, 1000);
    return () => clearInterval(timer);
  }, [upcomingEvent]);

  const g = (key, fallback = '') => {
    const val = settings[key];
    if (!val) return fallback;
    if (typeof val === 'string') return val;
    if (typeof val === 'object' && val !== null) {
      return val[language] || val.id || val.en || fallback;
    }
    return fallback;
  };

  // Judul tab browser dapat diatur dari Pengaturan (browser_title / site_name)
  useEffect(() => {
    const title = g('browser_title') || g('site_name');
    if (title) document.title = title;
  }, [settings, language]);

  if (loading) {
    return <div className="min-h-screen bg-[#f5f5f5] flex items-center justify-center"><Loading size="lg" /></div>;
  }

  const upcomingEvents = events.slice(0, 6);
  const galleryImages = gallery.slice(0, 8);
  
  // Get theme from settings
  const themeMode = settings.theme_mode?.id || 'preset';
  const themePreset = settings.theme_preset?.id || 'default';
  const themeAnimation = settings.theme_animation?.id || 'none';
  let themeColors = defaultColors;
  
  if (themeMode === 'custom' && settings.theme_colors?.id) {
    try { themeColors = { ...defaultColors, ...JSON.parse(settings.theme_colors.id) }; } catch {}
  } else if (themePresets[themePreset]) {
    themeColors = themePresets[themePreset].colors;
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: themeColors.background }}>
      {themeAnimation === 'snow' && <SnowfallAnimation />}
      {themeAnimation === 'confetti' && <ConfettiAnimation colors={[themeColors.primary, themeColors.secondary, themeColors.accent]} />}
      {themeAnimation === 'fireworks' && <FireworksAnimation colors={[themeColors.primary, themeColors.secondary, themeColors.accent]} />}
      <Navbar settings={settings} />
      
      {/* Hero */}
      <section id="beranda" className="relative overflow-hidden" style={{ backgroundColor: themeColors.primary }}>
        <div className="absolute inset-0 hero-pattern opacity-50" />
        <div className="absolute top-0 right-0 w-1/2 h-full" style={{ background: `linear-gradient(to left, ${themeColors.secondary}33, transparent)` }} />
        
        <div className="relative max-w-6xl mx-auto px-4 py-20 md:py-28">
          <div className="max-w-2xl animate-in">
            {/* Logo PKAG */}
            <div className="mb-8">
              <div className="inline-block bg-white rounded-2xl p-4 shadow-xl">
                <img src="/pkag-logo.png" alt="PKAG" className="w-20 h-20 md:w-28 md:h-28 object-contain" />
              </div>
            </div>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-white leading-tight">
              {g('site_name') && (
                <span className="block text-lg md:text-xl font-semibold text-white/80 uppercase tracking-widest mb-4">
                  {g('site_name')}
                </span>
              )}
              {g('hero_title', 'Temukan Event Menarik Bersama Kami')}
            </h1>
            <p className="mt-6 text-lg text-white/80 leading-relaxed">
              {g('hero_subtitle', 'Daftar dengan mudah, dapatkan tiket digital, dan nikmati pengalaman event yang tak terlupakan.')}
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <a href="#event">
                <Button variant="accent" size="lg">
                  {g('hero_cta_primary', 'Jelajahi Event')} 
                  <ArrowRightIcon className="w-5 h-5" />
                </Button>
              </a>
            </div>
          </div>
        </div>
        
        {/* Wave divider */}
        <div className="absolute -bottom-px left-0 right-0 leading-none">
          <svg className="block w-full" viewBox="0 0 1440 60" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M0 60V30C240 50 480 60 720 50C960 40 1200 10 1440 30V60H0Z" fill="#f5f5f5"/>
          </svg>
        </div>
      </section>

      {/* Countdown & Stats */}
      <section className="py-16 bg-[#f5f5f5]">
        <div className="max-w-6xl mx-auto px-4">
          {/* Countdown for upcoming event */}
          {upcomingEvent && (
            <div className="bg-white rounded-2xl p-6 md:p-8 shadow-[0_1px_3px_rgba(0,43,92,0.08),0_4px_12px_rgba(0,43,92,0.05)] mb-8">
              <div className="text-center mb-6">
                <div className="flex items-center justify-center gap-2 text-[#E31937] font-semibold text-sm uppercase tracking-wider mb-2">
                  <ClockIcon className="w-4 h-4" />
                  <span>{t('countdown.upcoming')}</span>
                </div>
                <h3 className="text-xl md:text-2xl font-bold text-[#002B5C]">
                  {language === 'id' ? upcomingEvent.name_id : upcomingEvent.name_en}
                </h3>
                <p className="text-gray-500 text-sm mt-1">
                  {new Date(upcomingEvent.event_date).toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', { 
                    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' 
                  })}
                  {upcomingEvent.location && ` • ${upcomingEvent.location}`}
                </p>
              </div>
              
              <div className="grid grid-cols-4 gap-3 md:gap-6 max-w-lg mx-auto">
                {[
                  { value: countdown.days, label: t('countdown.days') },
                  { value: countdown.hours, label: t('countdown.hours') },
                  { value: countdown.minutes, label: t('countdown.minutes') },
                  { value: countdown.seconds, label: t('countdown.seconds') },
                ].map((item, i) => (
                  <div key={i} className="text-center">
                    <div className="bg-[#002B5C] text-white rounded-xl p-3 md:p-4 mb-2">
                      <span className="text-2xl md:text-4xl font-bold">
                        {String(item.value).padStart(2, '0')}
                      </span>
                    </div>
                    <span className="text-xs md:text-sm text-gray-500 font-medium">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Events */}
      <section id="event" className="py-16 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-10">
            <h2 className="text-3xl md:text-4xl font-bold text-[#002B5C]">{t('events.upcoming')}</h2>
          </div>
          {upcomingEvents.length > 0 ? (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 stagger">
              {upcomingEvents.map((e) => <EventCard key={e.id} event={e} />)}
            </div>
          ) : (
            <div className="text-center py-12 bg-gray-50 rounded-lg">
              <p className="text-gray-500">{t('events.empty')}</p>
            </div>
          )}
        </div>
      </section>

      {/* Gallery */}
      <section id="galeri" className="py-16 bg-[#f5f5f5]">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-10">
            <h2 className="text-3xl md:text-4xl font-bold text-[#002B5C]">{t('gallery.title')}</h2>
          </div>
          {galleryImages.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {galleryImages.map((img) => (
                <div 
                  key={img.id} 
                  className="aspect-square bg-white rounded-lg overflow-hidden shadow-sm cursor-pointer hover:shadow-lg transition-all duration-300 hover:-translate-y-1"
                  onClick={() => setSelectedImage(img)}
                >
                  <img 
                    src={img.image_path} 
                    alt={language === 'id' ? img.title_id : img.title_en || 'Gallery image'} 
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 bg-white rounded-lg">
              <p className="text-gray-500">{t('gallery.empty')}</p>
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
          <button
            onClick={() => setSelectedImage(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          >
            <XIcon className="w-6 h-6 text-white" />
          </button>
          <div className="relative max-w-4xl w-full">
            <img 
              src={selectedImage.image_path} 
              alt={selectedImage.title_id || selectedImage.title_en || ''}
              className="w-full h-auto max-h-[80vh] object-contain rounded-lg"
              onClick={(e) => e.stopPropagation()}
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
