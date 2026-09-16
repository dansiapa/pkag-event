import { useState, useEffect } from 'react';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { EventCard } from '../../components/EventCard';
import { Loading } from '../../components/ui';
import api from '../../utils/api';

export default function Events() {
  const { t } = useLanguageStore();
  const [events, setEvents] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.get('/events'), api.get('/settings')])
      .then(([e, s]) => {
        setEvents(e.data.data || []);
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
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">{t('events.title')}</h1>
          <p className="text-white/70 max-w-xl mx-auto">{t('events.subtitle')}</p>
        </div>
      </section>

      {/* Events Grid */}
      <section className="py-12">
        <div className="max-w-6xl mx-auto px-4">
          {events.length === 0 ? (
            <div className="text-center py-20 bg-white rounded-lg">
              <p className="text-gray-500">{t('events.noEvents')}</p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 stagger">
              {events.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          )}
        </div>
      </section>
      
      <Footer settings={settings} />
    </div>
  );
}
