import { MailIcon, PhoneIcon, MapPinIcon, InstagramIcon, YoutubeIcon } from './icons';
import { useLanguageStore } from '../hooks/useLanguage';

export function Footer({ settings = {} }) {
  const { language } = useLanguageStore();
  const g = (key, fallback = '') => {
    const val = settings[key];
    if (!val) return fallback;
    if (typeof val === 'string') return val;
    if (typeof val === 'object' && val !== null) {
      return val[language] || val.id || val.en || fallback;
    }
    return fallback;
  };

  return (
    <footer>
      {/* About Us */}
      <div className="bg-[#f5f5f5]">
        <div className="max-w-6xl mx-auto px-4 pb-12 -mt-16 relative z-10">
          <div className="bg-white rounded-2xl p-6 md:p-10 shadow-[0_1px_3px_rgba(0,43,92,0.08),0_4px_12px_rgba(0,43,92,0.05)]">
            <div className="grid lg:grid-cols-[0.8fr_1.2fr] gap-6 lg:gap-10 items-center text-center lg:text-left">
              <h2 className="text-3xl md:text-4xl font-bold text-[#002B5C]">
                {g('about_title', language === 'en' ? 'About PKAG Event' : 'Tentang PKAG Event')}
              </h2>
              <p className="text-gray-600 leading-relaxed text-base md:text-lg">
                {g('about_description', language === 'en' 
                  ? 'PKAG ASTRA Event is an event registration platform that makes it easy for you to discover, register, and manage attendance at various official PKAG ASTRA events.'
                  : 'PKAG ASTRA Event adalah platform registrasi event yang memudahkan Anda untuk menemukan, mendaftar, dan mengelola kehadiran di berbagai acara resmi PKAG ASTRA.')}
              </p>
            </div>
            
            {/* Contact & Social */}
            <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-gray-500 mt-8 pt-6 border-t border-gray-100">
              {g('contact_email') && (
                <a href={`mailto:${g('contact_email')}`} className="flex items-center gap-2 hover:text-[#002B5C] transition-colors">
                  <MailIcon className="w-4 h-4" />
                  <span>{g('contact_email')}</span>
                </a>
              )}
              {g('contact_phone') && (
                <a href={`tel:${g('contact_phone')}`} className="flex items-center gap-2 hover:text-[#002B5C] transition-colors">
                  <PhoneIcon className="w-4 h-4" />
                  <span>{g('contact_phone')}</span>
                </a>
              )}
              {g('contact_address') && (
                <div className="flex items-center gap-2">
                  <MapPinIcon className="w-4 h-4" />
                  <span>{g('contact_address')}</span>
                </div>
              )}
            </div>
            
            {/* Social */}
            {(g('social_instagram') || g('social_youtube')) && (
              <div className="flex justify-center gap-3 mt-6">
                {g('social_instagram') && (
                  <a href={g('social_instagram')} target="_blank" rel="noopener noreferrer" 
                     className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-[#E31937] hover:text-white transition-all">
                    <InstagramIcon className="w-5 h-5" />
                  </a>
                )}
                {g('social_youtube') && (
                  <a href={g('social_youtube')} target="_blank" rel="noopener noreferrer"
                     className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-[#E31937] hover:text-white transition-all">
                    <YoutubeIcon className="w-5 h-5" />
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      
      {/* Bottom Bar */}
      <div className="bg-white">
        <div className="max-w-6xl mx-auto px-4 py-6">
          {/* Partner Logos */}
          <div className="flex flex-col md:flex-row items-center justify-center gap-8 mb-6">
            <a href="https://www.astra.co.id" target="_blank" rel="noopener noreferrer" className="flex items-center hover:opacity-80 transition-opacity">
              <img src="/logo-astra.png" alt="Astra International" className="h-10 object-contain" />
            </a>
            <div className="hidden md:block w-px h-10 bg-gray-300"></div>
            <a href="https://www.astra.co.id" target="_blank" rel="noopener noreferrer" className="flex items-center hover:opacity-80 transition-opacity">
              <img src="/logo-01-indonesia.png" alt="01 Indonesia" className="h-12 object-contain" />
            </a>
          </div>
          
          {/* Copyright */}
          <div className="text-center text-sm text-gray-500">
            © {new Date().getFullYear()} {g('footer_copyright', 'PKAG ASTRA. All rights reserved.')}
          </div>
        </div>
      </div>
    </footer>
  );
}
