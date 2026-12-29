import { useLanguageStore } from '../../hooks/useLanguage';
import SiteShell from '../../site/SiteShell';
import { HeroSection, EventsSection } from '../../site/sections';

// Semua event aktif, dengan gaya yang sama seperti halaman lain.
export default function Events() {
  const { t } = useLanguageStore();
  return (
    <SiteShell title={t('events.title')}>
      <HeroSection s={{ kicker: t('events.subtitle'), title: t('events.title').toUpperCase() }} />
      <EventsSection s={{}} />
    </SiteShell>
  );
}
