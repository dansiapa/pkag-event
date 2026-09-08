import { Mail, Phone, MapPin, Instagram, Youtube } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguageStore } from '../hooks/useLanguage';

export function Footer({ settings = {} }) {
  const { language } = useLanguageStore();
  const g = (key, fallback = '') => settings[key]?.[language] || settings[key]?.id || settings[key] || fallback;

  return (
    <footer className="bg-[#002B5C] text-white">
      {/* Main Footer */}
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="grid md:grid-cols-4 gap-8">
          {/* Brand */}
          <div className="md:col-span-2">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-white rounded-lg flex items-center justify-center">
                <span className="text-[#002B5C] font-bold text-lg">P</span>
              </div>
              <span className="font-bold text-xl">PKAG Event</span>
            </div>
            <p className="text-white/70 text-sm leading-relaxed max-w-sm">
              {g('footer_description', 'Platform registrasi event resmi PKAG ASTRA. Temukan dan ikuti berbagai event menarik bersama kami.')}
            </p>
          </div>
          
          {/* Quick Links */}
          <div>
            <h4 className="font-semibold text-white mb-4">Navigasi</h4>
            <div className="space-y-3">
              <Link to="/" className="block text-sm text-white/70 hover:text-white transition-colors">Beranda</Link>
              <Link to="/events" className="block text-sm text-white/70 hover:text-white transition-colors">Event</Link>
              <Link to="/gallery" className="block text-sm text-white/70 hover:text-white transition-colors">Galeri</Link>
            </div>
          </div>
          
          {/* Contact */}
          <div>
            <h4 className="font-semibold text-white mb-4">Kontak</h4>
            <div className="space-y-3 text-sm text-white/70">
              {g('contact_email') && (
                <a href={`mailto:${g('contact_email')}`} className="flex items-center gap-2 hover:text-white transition-colors">
                  <Mail className="w-4 h-4" />
                  <span>{g('contact_email')}</span>
                </a>
              )}
              {g('contact_phone') && (
                <a href={`tel:${g('contact_phone')}`} className="flex items-center gap-2 hover:text-white transition-colors">
                  <Phone className="w-4 h-4" />
                  <span>{g('contact_phone')}</span>
                </a>
              )}
              {g('contact_address') && (
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>{g('contact_address')}</span>
                </div>
              )}
            </div>
            
            {/* Social */}
            {(g('social_instagram') || g('social_youtube')) && (
              <div className="flex gap-2 mt-4">
                {g('social_instagram') && (
                  <a href={g('social_instagram')} target="_blank" rel="noopener noreferrer" 
                     className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center text-white/70 hover:bg-[#E31937] hover:text-white transition-all">
                    <Instagram className="w-5 h-5" />
                  </a>
                )}
                {g('social_youtube') && (
                  <a href={g('social_youtube')} target="_blank" rel="noopener noreferrer"
                     className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center text-white/70 hover:bg-[#E31937] hover:text-white transition-all">
                    <Youtube className="w-5 h-5" />
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      
      {/* Bottom Bar */}
      <div className="border-t border-white/10">
        <div className="max-w-6xl mx-auto px-4 py-4 text-center text-sm text-white/50">
          © {new Date().getFullYear()} {g('footer_copyright', 'PKAG ASTRA. All rights reserved.')}
        </div>
      </div>
    </footer>
  );
}
