import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { UsersIcon, ClockIcon } from '../../components/icons';
import { registrationWindow, formatWib } from '../../utils/registrationWindow';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Loading } from '../../components/ui';
import api from '../../utils/api';
import SiteShell from '../../site/SiteShell';
import { BookingLayout } from '../../site/Booking';
import { Panel, PillButton } from '../../site/sections';
import { useSiteStore } from '../../site/useSite';
import { tx } from '../../site/helpers';

// Detail event (Page 2 di alur desain): ringkasan, waktu & tempat, tombol booking.
export default function EventDetail() {
  const { slug } = useParams();
  const { language, t } = useLanguageStore();
  const booking = useSiteStore((s) => s.site.booking);
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/events/${slug}`)
      .then((e) => setEvent(e.data.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loading size="lg" /></div>;
  if (!event) {
    return (
      <SiteShell>
        <p className="site-h text-2xl text-center py-24">{language === 'en' ? 'Event not found' : 'Event tidak ditemukan'}</p>
      </SiteShell>
    );
  }

  const name = language === 'id' ? event.name_id : event.name_en;
  const description = language === 'id' ? event.description_id : event.description_en;
  const isSoldOut = event.available_tickets <= 0 && Number(event.allow_over_capacity) !== 1;
  const regWindow = registrationWindow(event);
  const isClosed = !event.registration_open || regWindow.state === 'closed';
  const notYetOpen = regWindow.state === 'not_yet';

  return (
    <SiteShell title={name}>
      <BookingLayout event={event} kicker={language === 'en' ? 'Event Overview' : 'Tentang Event'} title={name}>
        <Panel>
          <h2 className="site-h text-2xl mb-2">{language === 'id' ? 'Deskripsi' : 'Description'}</h2>
          <p className="whitespace-pre-line leading-relaxed">{description || (language === 'en' ? 'No description available.' : 'Belum ada deskripsi.')}</p>
          <div className="flex items-center gap-2 mt-5 site-h text-lg">
            <UsersIcon className="w-5 h-5" />
            {Math.max(event.available_tickets, 0)} / {event.total_tickets} {t('events.seatsLeft')}
          </div>
          {(regWindow.start || regWindow.end) && (
            <div className="flex items-start gap-2 mt-2 site-h text-lg">
              <ClockIcon className="w-5 h-5 mt-0.5" />
              <div>
                {regWindow.start && <p>{language === 'id' ? 'Registrasi dibuka' : 'Registration opens'}: {formatWib(regWindow.start, language)}</p>}
                {regWindow.end && <p>{language === 'id' ? 'Registrasi ditutup' : 'Registration closes'}: {formatWib(regWindow.end, language)}</p>}
              </div>
            </div>
          )}
          <div className="mt-6">
            {isSoldOut ? (
              <span className="site-h inline-block rounded-full px-5 py-2 text-lg bg-white/70">{t('events.soldOut')}</span>
            ) : notYetOpen ? (
              <span className="site-h inline-block rounded-full px-5 py-2 text-lg bg-white/70">{language === 'id' ? 'Registrasi belum dibuka' : 'Registration not open yet'}</span>
            ) : isClosed ? (
              <span className="site-h inline-block rounded-full px-5 py-2 text-lg bg-white/70">{t('events.closed')}</span>
            ) : (
              <PillButton to={`/events/${slug}/register`} dark className="text-xl px-8 py-3">
                {tx(booking?.title, language, t('events.register'))}
              </PillButton>
            )}
          </div>
        </Panel>
      </BookingLayout>
    </SiteShell>
  );
}
