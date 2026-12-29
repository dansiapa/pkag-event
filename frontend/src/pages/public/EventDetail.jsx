import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { CalendarIcon, MapPinIcon, UsersIcon, ArrowLeftIcon, ExternalLinkIcon } from '../../components/icons';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { Button, Loading } from '../../components/ui';
import api from '../../utils/api';
import { getImageUrl } from '../../utils/imageUrl';

export default function EventDetail() {
  const { slug } = useParams();
  const { language, t } = useLanguageStore();
  const [event, setEvent] = useState(null);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.get(`/events/${slug}`), api.get('/settings')])
      .then(([e, s]) => {
        setEvent(e.data.data);
        setSettings(s.data.data || {});
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [slug]);

  const formatDate = (date) => new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date(date));

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loading size="lg" /></div>;
  if (!event) return <div className="min-h-screen flex items-center justify-center"><p>Event not found</p></div>;

  const name = language === 'id' ? event.name_id : event.name_en;
  const description = language === 'id' ? event.description_id : event.description_en;
  const isSoldOut = event.available_tickets <= 0 && Number(event.allow_over_capacity) !== 1;
  const isClosed = !event.registration_open;
  const posterUrl = getImageUrl(event.poster_path);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar settings={settings} />
      <div className="pt-16">
        {/* Header */}
        <div className="relative h-72 md:h-80">
          {posterUrl ? (
            <img src={posterUrl} alt={name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-blue-600 to-violet-600" />
          )}
          <div className="absolute inset-0 bg-slate-900/60" />
          <div className="absolute inset-0 flex items-end">
            <div className="max-w-6xl mx-auto px-4 pb-8 w-full animate-in">
              <Link to="/events" className="inline-flex items-center gap-2 text-white/80 hover:text-white mb-4 text-sm">
                <ArrowLeftIcon className="w-4 h-4" />{t('common.back')}
              </Link>
              <h1 className="text-2xl md:text-4xl font-bold text-white">{name}</h1>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="max-w-6xl mx-auto px-4 py-10">
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <div className="bg-white rounded-xl p-6 border border-slate-200 animate-in">
                <h2 className="text-lg font-semibold text-slate-900 mb-4">{language === 'id' ? 'Deskripsi' : 'Description'}</h2>
                <p className="text-slate-600 whitespace-pre-line leading-relaxed">{description || 'No description available.'}</p>
              </div>
            </div>

            <div>
              <div className="bg-white rounded-xl p-5 border border-slate-200 sticky top-20 animate-in">
                <div className="space-y-4 mb-6">
                  <div className="flex items-start gap-3">
                    <CalendarIcon className="w-5 h-5 text-blue-600 mt-0.5" />
                    <div>
                      <p className="font-medium text-slate-900 text-sm">{t('events.date')}</p>
                      <p className="text-slate-500 text-sm">{formatDate(event.event_date)}</p>
                    </div>
                  </div>
                  {event.location && (
                    <div className="flex items-start gap-3">
                      <MapPinIcon className="w-5 h-5 text-blue-600 mt-0.5" />
                      <div>
                        <p className="font-medium text-slate-900 text-sm">{t('events.location')}</p>
                        <p className="text-slate-500 text-sm">{event.location}</p>
                        {event.location_url && (
                          <a href={event.location_url} target="_blank" rel="noopener noreferrer"
                            className="text-blue-600 text-sm inline-flex items-center gap-1 hover:underline mt-1">
                            Lihat Peta <ExternalLinkIcon className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="flex items-start gap-3">
                    <UsersIcon className="w-5 h-5 text-blue-600 mt-0.5" />
                    <div>
                      <p className="font-medium text-slate-900 text-sm">{language === 'id' ? 'Kapasitas' : 'Capacity'}</p>
                      <p className="text-slate-500 text-sm">{Math.max(event.available_tickets, 0)} / {event.total_tickets} {t('events.seatsLeft')}</p>
                    </div>
                  </div>
                </div>

                {isSoldOut ? (
                  <Button disabled className="w-full">{t('events.soldOut')}</Button>
                ) : isClosed ? (
                  <Button disabled className="w-full">{t('events.closed')}</Button>
                ) : (
                  <Link to={`/events/${slug}/register`}>
                    <Button className="w-full">{t('events.register')}</Button>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <Footer settings={settings} />
    </div>
  );
}
