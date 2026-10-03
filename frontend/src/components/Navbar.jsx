import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { MenuIcon, XIcon } from './icons';
import { useLanguageStore } from '../hooks/useLanguage';

export function Navbar({ settings = {} }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { language, setLanguage } = useLanguageStore();
  const location = useLocation();

  const siteName = (() => {
    const val = settings.site_name;
    if (!val) return 'PKAG Event';
    if (typeof val === 'string') return val;
    return val[language] || val.id || val.en || 'PKAG Event';
  })();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const links = [
    { to: '#beranda', label: 'Beranda' },
    { to: '#event', label: 'Event' },
    { to: '#galeri', label: 'Galeri' },
  ];

  const isHome = location.pathname === '/';

  // Di halaman selain beranda (mis. /gallery), anchor #event/#galeri tidak
  // ada sehingga tautan diarahkan ke beranda + hash agar tetap berfungsi.
  const hrefFor = (hash) => (isHome ? hash : `/${hash}`);

  const isActive = (path) => isHome && (location.hash === path || (path === '#beranda' && location.hash === ''));

  return (
    <nav className={`sticky top-0 z-50 transition-all duration-300 ${scrolled ? 'bg-[#002B5C] shadow-lg' : 'bg-[#002B5C]'}`}>
      {/* Top accent line */}
      <div className="h-1 bg-[#E31937]" />
      
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex items-center justify-between h-16">
          <a href={hrefFor('#beranda')} className="flex items-center gap-3">
            <div className="bg-white rounded-lg p-1.5 shadow-md">
              <img src="/pkag-logo.png" alt="PKAG" className="w-8 h-8 object-contain" />
            </div>
            <span className="font-bold text-white text-lg tracking-tight">{siteName}</span>
          </a>

          {/* Desktop */}
          <div className="hidden md:flex items-center gap-1">
            {links.map((link) => (
              <a
                key={link.to}
                href={hrefFor(link.to)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                  isActive(link.to) 
                    ? 'bg-white/20 text-white' 
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                {link.label}
              </a>
            ))}
            <div className="ml-4 pl-4 border-l border-white/20">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="bg-transparent text-white text-sm font-medium cursor-pointer focus:outline-none"
              >
                <option value="id" className="text-gray-900">ID</option>
                <option value="en" className="text-gray-900">EN</option>
              </select>
            </div>
          </div>

          {/* Mobile Toggle */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
          >
            {mobileOpen ? <XIcon className="w-6 h-6" /> : <MenuIcon className="w-6 h-6" />}
          </button>
        </div>

        {/* Mobile Menu */}
        {mobileOpen && (
          <div className="md:hidden py-4 border-t border-white/10 animate-slide-down">
            <div className="flex flex-col gap-1">
              {links.map((link) => (
                <a
                  key={link.to}
                  href={hrefFor(link.to)}
                  onClick={() => setMobileOpen(false)}
                  className={`px-4 py-3 rounded-lg text-sm font-medium ${
                    isActive(link.to) 
                      ? 'bg-white/20 text-white' 
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {link.label}
                </a>
              ))}
              <div className="px-4 pt-3 mt-2 border-t border-white/10">
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full bg-white/10 text-white text-sm rounded-lg px-3 py-2 focus:outline-none"
                >
                  <option value="id" className="text-gray-900">Bahasa Indonesia</option>
                  <option value="en" className="text-gray-900">English</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
