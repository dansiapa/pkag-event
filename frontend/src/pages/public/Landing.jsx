import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Users, MapPin, CheckCircle, Star } from 'lucide-react';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { EventCard } from '../../components/EventCard';
import { Button, Loading } from '../../components/ui';
import api from '../../utils/api';

export default function Landing() {
  const { language } = useLanguageStore();
  const [events, setEvents] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.get('/events'), api.get('/settings')])
      .then(([e, s]) => {
        setEvents(e.data.data || []);
        setSettings(s.data.data || {});
      }).catch(console.error).finally(() => setLoading(false));
  }, []);

  const g = (key, fallback = '') => settings[key]?.[language] || settings[key]?.id || fallback;

  if (loading) {
    return <div className="min-h-screen bg-[#f5f5f5] flex items-center justify-center"><Loading size="lg" /></div>;
  }

  const upcomingEvents = events.slice(0, 6);

  return (
    <div className="min-h-screen bg-[#f5f5f5]">
      <Navbar />
      
      {/* Hero */}
      <section className="relative bg-[#002B5C] overflow-hidden">
        <div className="absolute inset-0 hero-pattern opacity-50" />
        <div className="absolute top-0 right-0 w-1/2 h-full bg-gradient-to-l from-[#E31937]/20 to-transparent" />
        
        <div className="relative max-w-6xl mx-auto px-4 py-20 md:py-28">
          <div className="max-w-2xl animate-in">
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 rounded-full text-white/90 text-sm font-medium mb-6">
              <Star className="w-4 h-4 text-[#E31937]" />
              Platform Event Resmi PKAG ASTRA
            </div>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-white leading-tight">
              {g('hero_title', 'Temukan Event Menarik Bersama Kami')}
            </h1>
            <p className="mt-6 text-lg text-white/80 leading-relaxed">
              {g('hero_subtitle', 'Daftar dengan mudah, dapatkan tiket digital, dan nikmati pengalaman event yang tak terlupakan.')}
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link to="/events">
                <Button variant="accent" size="lg">
                  {g('hero_cta_primary', 'Jelajahi Event')} 
                  <ArrowRight className="w-5 h-5" />
                </Button>
              </Link>
              <a href="#about">
                <Button variant="secondary" size="lg" className="border-white/30 text-white hover:bg-white/10 hover:border-white/50">
                  {g('hero_cta_secondary', 'Pelajari Lebih Lanjut')}
                </Button>
              </a>
            </div>
          </div>
        </div>
        
        {/* Wave divider */}
        <div className="absolute bottom-0 left-0 right-0">
          <svg viewBox="0 0 1440 60" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M0 60V30C240 50 480 60 720 50C960 40 1200 10 1440 30V60H0Z" fill="#f5f5f5"/>
          </svg>
        </div>
      </section>

      {/* Stats */}
      <section className="py-16 bg-[#f5f5f5]">
        <div className="max-w-6xl mx-auto px-4">
          <div className="grid grid-cols-3 gap-4 md:gap-8">
            {[
              { icon: Calendar, value: g('stats_events_count', events.length + '+'), label: g('stats_events_label', 'Event'), color: 'bg-[#002B5C]' },
              { icon: Users, value: g('stats_participants_count', '500+'), label: g('stats_participants_label', 'Peserta'), color: 'bg-[#E31937]' },
              { icon: MapPin, value: g('stats_locations_count', '10+'), label: g('stats_locations_label', 'Lokasi'), color: 'bg-[#002B5C]' },
            ].map((stat, i) => (
              <div key={i} className="bg-white rounded-lg p-6 text-center shadow-[0_1px_3px_rgba(0,43,92,0.08),0_4px_12px_rgba(0,43,92,0.05)]">
                <div className={`inline-flex items-center justify-center w-12 h-12 rounded-lg ${stat.color} text-white mb-4`}>
                  <stat.icon className="w-6 h-6" />
                </div>
                <div className="text-3xl md:text-4xl font-bold text-[#002B5C]">{stat.value}</div>
                <div className="text-gray-500 text-sm mt-1">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Events */}
      {upcomingEvents.length > 0 && (
        <section className="py-16 bg-white">
          <div className="max-w-6xl mx-auto px-4">
            <div className="flex items-end justify-between mb-10">
              <div>
                <span className="text-[#E31937] font-semibold text-sm uppercase tracking-wider">Event Terbaru</span>
                <h2 className="text-3xl md:text-4xl font-bold text-[#002B5C] mt-2">Event Mendatang</h2>
              </div>
              <Link to="/events" className="hidden md:flex items-center gap-2 text-[#002B5C] hover:text-[#E31937] font-semibold transition-colors">
                Lihat Semua <ArrowRight className="w-5 h-5" />
              </Link>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 stagger">
              {upcomingEvents.map((e) => <EventCard key={e.id} event={e} />)}
            </div>
            <div className="text-center mt-10 md:hidden">
              <Link to="/events"><Button>Lihat Semua Event</Button></Link>
            </div>
          </div>
        </section>
      )}

      {/* Features */}
      <section className="py-16 bg-[#f5f5f5]">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-12">
            <span className="text-[#E31937] font-semibold text-sm uppercase tracking-wider">Keunggulan</span>
            <h2 className="text-3xl md:text-4xl font-bold text-[#002B5C] mt-2">Kenapa PKAG Event?</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { title: 'Pendaftaran Mudah', desc: 'Daftar event hanya dalam hitungan menit dengan proses yang simpel dan cepat.' },
              { title: 'Tiket Digital', desc: 'Dapatkan tiket digital langsung ke email Anda. Tidak perlu print, ramah lingkungan.' },
              { title: 'Check-in Cepat', desc: 'Scan QR code untuk check-in instan saat tiba di lokasi event.' },
            ].map((item, i) => (
              <div key={i} className="bg-white rounded-lg p-6 shadow-[0_1px_3px_rgba(0,43,92,0.08),0_4px_12px_rgba(0,43,92,0.05)] hover:shadow-[0_4px_12px_rgba(0,43,92,0.12),0_8px_24px_rgba(0,43,92,0.08)] transition-all duration-300">
                <div className="w-12 h-12 rounded-lg bg-[#002B5C] flex items-center justify-center mb-4">
                  <CheckCircle className="w-6 h-6 text-white" />
                </div>
                <h3 className="font-bold text-[#002B5C] text-lg mb-2">{item.title}</h3>
                <p className="text-gray-600 text-sm leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* About */}
      <section id="about" className="py-16 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <div className="max-w-3xl mx-auto text-center">
            <span className="text-[#E31937] font-semibold text-sm uppercase tracking-wider">Tentang Kami</span>
            <h2 className="text-3xl md:text-4xl font-bold text-[#002B5C] mt-2 mb-6">{g('about_title', 'Tentang PKAG Event')}</h2>
            <p className="text-gray-600 leading-relaxed text-lg">
              {g('about_description', 'PKAG ASTRA Event adalah platform registrasi event yang memudahkan Anda untuk menemukan, mendaftar, dan mengelola kehadiran di berbagai acara resmi PKAG ASTRA.')}
            </p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 bg-[#f5f5f5]">
        <div className="max-w-6xl mx-auto px-4">
          <div className="relative bg-[#002B5C] rounded-2xl p-8 md:p-12 overflow-hidden">
            <div className="absolute inset-0 hero-pattern opacity-30" />
            <div className="absolute top-0 right-0 w-1/3 h-full bg-gradient-to-l from-[#E31937]/30 to-transparent" />
            
            <div className="relative text-center">
              <h2 className="text-2xl md:text-4xl font-bold text-white mb-4">
                {g('cta_title', 'Siap Bergabung?')}
              </h2>
              <p className="text-white/80 mb-8 max-w-lg mx-auto">
                {g('cta_subtitle', 'Temukan event menarik dan daftar sekarang untuk pengalaman yang tak terlupakan.')}
              </p>
              <Link to="/events">
                <Button variant="accent" size="lg">
                  {g('cta_button', 'Daftar Sekarang')} <ArrowRight className="w-5 h-5" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <Footer settings={settings} />
    </div>
  );
}
