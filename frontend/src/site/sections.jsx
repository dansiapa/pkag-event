import { useEffect, useMemo, useState } from 'react';
import { MailIcon, PhoneIcon, MapPinIcon, InstagramIcon, PlusIcon, MinusIcon } from '../components/icons';
import { GalleryGrid } from '../components/GalleryGrid';
import { useLanguageStore } from '../hooks/useLanguage';
import api from '../utils/api';
import { getImageUrl } from '../utils/imageUrl';
import { useSiteStore, pickEvent } from './useSite';
import { tx, assetUrl, fillTemplate, safeHref } from './helpers';
import { Doodle, SiteLink } from './SiteShell';

const eventName = (e, lang) => (e ? (lang === 'en' ? e.name_en || e.name_id : e.name_id || e.name_en) : '');
const fmtDate = (d, lang, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => {
  try { return new Date(d).toLocaleDateString(lang === 'en' ? 'en-GB' : 'id-ID', { timeZone: 'Asia/Jakarta', ...opts }); } catch { return ''; }
};
const eventHref = (e, target) => (e ? (target === 'detail' ? `/events/${e.slug}` : `/events/${e.slug}/register`) : '');

export function PillButton({ to, children, className = '', dark = false }) {
  const style = dark
    ? { background: 'var(--site-button)', color: 'var(--site-button-text)' }
    : { background: 'var(--site-pill)', color: 'var(--site-pill-text)' };
  return (
    <SiteLink to={to} style={style}
      className={`site-h inline-flex items-center justify-center text-center rounded-full px-5 py-2 text-base md:text-lg uppercase tracking-wide shadow-md hover:brightness-95 transition ${className}`}>
      {children}
    </SiteLink>
  );
}

// Judul halaman: kicker kecil, judul besar berjarak huruf, subjudul.
export function HeroSection({ s }) {
  const { language } = useLanguageStore();
  const center = s.align === 'center';
  return (
    <section className={`relative max-w-7xl mx-auto px-4 md:px-10 pt-8 md:pt-10 pb-4 ${center ? 'text-center' : ''}`}>
      {tx(s.kicker, language) && <p className="site-d text-xl md:text-2xl" style={{ color: 'var(--site-text)' }}>{tx(s.kicker, language)}</p>}
      <div className={`relative inline-block ${center ? 'mx-auto' : ''}`}>
        <h1 className="site-d text-3xl sm:text-5xl md:text-6xl tracking-[0.08em] sm:tracking-[0.15em] leading-tight" style={{ color: 'var(--site-text)' }}>
          {tx(s.title, language)}
        </h1>
        <Doodle className="absolute -right-14 -top-4 w-14 h-12 hidden sm:block" flip />
      </div>
      {tx(s.subtitle, language) && (
        <p className="site-d mt-1 text-sm md:text-base tracking-[0.12em] uppercase" style={{ color: 'var(--site-text)' }}>
          {tx(s.subtitle, language)}
        </p>
      )}
    </section>
  );
}

function ComingSoon({ text }) {
  if (!text) return null;
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <span className="site-d text-xl sm:text-3xl md:text-4xl whitespace-nowrap uppercase tracking-wider -rotate-6 skew-x-[-8deg] drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)]"
        style={{ color: '#FFF4DF' }}>
        {text}
      </span>
    </div>
  );
}

function Chevrons() {
  return (
    <svg viewBox="0 0 48 32" className="w-10 h-8 shrink-0 hidden lg:block" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="7" strokeLinejoin="miter" opacity="0.55">
        <path d="M4 4 L16 16 L4 28" /><path d="M24 4 L36 16 L24 28" />
      </g>
    </svg>
  );
}

// Carousel Upcoming Event: kartu tengah besar (aktif), kiri/kanan kecil.
export function UpcomingSection({ s }) {
  const { language } = useLanguageStore();
  const events = useSiteStore((st) => st.events);

  const cards = useMemo(() => {
    const list = (s.cards || []).map((c) => {
      if (c.source === 'event') {
        const ev = c.event_id ? events.find((e) => String(e.id) === String(c.event_id)) : (c.featured ? pickEvent(events) : null);
        return ev ? { ...c, event: ev } : null;
      }
      return c;
    }).filter(Boolean);
    if (list.length) return list;
    // Tanpa kartu: tampilkan otomatis 3 event aktif terdekat.
    const now = Date.now();
    return events
      .filter((e) => new Date(e.event_date).getTime() > now)
      .sort((a, b) => new Date(a.event_date) - new Date(b.event_date))
      .slice(0, 3)
      .map((e, i) => ({ id: `auto-${e.id}`, source: 'event', event: e, featured: i === 0 }));
  }, [s.cards, events]);

  const featuredIndex = Math.max(0, cards.findIndex((c) => c.featured));
  const [active, setActive] = useState(featuredIndex);
  useEffect(() => { setActive(featuredIndex); }, [featuredIndex]);

  const cardTitle = (c) => (c.event ? (tx(c.title, language) || eventName(c.event, language)) : tx(c.title, language));
  const cardImage = (c) => assetUrl(c.image) || (c.event?.poster_path ? getImageUrl(c.event.poster_path) : '');
  const cardHref = (c) => (c.event ? eventHref(c.event, s.button_target) : safeHref(c.link));

  const n = cards.length;
  const cur = cards[active] || null;
  const prev = n >= 3 ? cards[(active - 1 + n) % n] : null;
  const next = n >= 2 ? cards[(active + 1) % n] : null;

  const SideCard = ({ c, i }) => (
    <button type="button" onClick={() => setActive(i)}
      className="group w-full rounded-lg p-3 pb-2 shadow-md transition hover:-translate-y-1 text-left"
      style={{ background: 'var(--site-card)' }}>
      <div className="relative aspect-[3/2] overflow-hidden bg-slate-300 shadow">
        {cardImage(c) && <img src={cardImage(c)} alt="" className={`w-full h-full object-cover ${c.event ? '' : 'grayscale-[30%] brightness-75'}`} />}
        {!c.event && <ComingSoon text={tx(c.badge, language)} />}
      </div>
      <p className="site-h text-center text-xl sm:text-2xl md:text-3xl uppercase tracking-wider mt-2 leading-tight" style={{ color: 'var(--site-muted)' }}>
        {cardTitle(c)}
      </p>
    </button>
  );

  const banner = cur?.event
    ? fillTemplate(tx(s.banner, language), { date: fmtDate(cur.event.event_date, language).toUpperCase(), event: eventName(cur.event, language) })
    : tx(cur?.badge, language);

  return (
    <section className="relative">
      <HeroSection s={s} />
      {!cur ? (
        <p className="site-h text-center text-xl py-16" style={{ color: 'var(--site-muted)' }}>
          {language === 'en' ? 'No upcoming events yet.' : 'Belum ada event mendatang.'}
        </p>
      ) : (
        <div className="max-w-7xl mx-auto px-4 md:px-6 mt-2">
          <div className="flex flex-col lg:flex-row items-center justify-center gap-4 lg:gap-6" style={{ color: 'var(--site-muted)' }}>
            {prev && <div className="hidden lg:block w-[23%] shrink-0"><SideCard c={prev} i={(active - 1 + n) % n} /></div>}
            {prev && <Chevrons />}

            <div className="relative w-full lg:w-[42%] shrink-0">
              <Doodle className="absolute -left-12 top-2 w-12 h-12 hidden lg:block" />
              {banner && (
                <div className="site-h text-center text-lg md:text-xl uppercase tracking-wider py-2 border-2 rounded-sm"
                  style={{ background: 'var(--site-card)', color: 'var(--site-text)', borderColor: 'var(--site-featured-border)' }}>
                  {banner}
                </div>
              )}
              <div className="px-4 pt-3 pb-4 rounded-b-lg shadow-lg" style={{ background: 'var(--site-featured)' }}>
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-300 shadow-md">
                  {cardImage(cur) && <img src={cardImage(cur)} alt={cardTitle(cur)} className="w-full h-full object-cover" />}
                  {!cur.event && <ComingSoon text={tx(cur.badge, language)} />}
                  {cardHref(cur) && (cur.event ? tx(s.button, language) : tx(cur.button, language)) && (
                    <PillButton to={cardHref(cur)} className="absolute right-3 bottom-3 text-sm md:text-base">
                      {cur.event ? tx(s.button, language) : tx(cur.button, language)}
                    </PillButton>
                  )}
                </div>
                <h2 className="site-h text-center text-3xl md:text-4xl uppercase tracking-wider mt-3" style={{ color: 'var(--site-text)' }}>
                  {cardTitle(cur)}
                </h2>
              </div>
            </div>

            {next && <Chevrons />}
            {next && <div className="hidden lg:block w-[23%] shrink-0"><SideCard c={next} i={(active + 1) % n} /></div>}
          </div>

          {/* Mobile/tablet: kartu lain sebagai pilihan di bawah */}
          {n > 1 && (
            <div className="lg:hidden grid grid-cols-2 gap-3 mt-4">
              {cards.map((c, i) => (i === active ? null : <SideCard key={c.id || i} c={c} i={i} />))}
            </div>
          )}
          {n > 1 && (
            <div className="flex justify-center gap-2 mt-4">
              {cards.map((c, i) => (
                <button key={c.id || i} type="button" aria-label={`Kartu ${i + 1}`} onClick={() => setActive(i)}
                  className="w-2.5 h-2.5 rounded-full transition"
                  style={{ background: i === active ? 'var(--site-button)' : 'color-mix(in srgb, var(--site-button) 30%, transparent)' }} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function useCountdown(target) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ms = target ? Math.max(0, new Date(target).getTime() - now) : 0;
  return {
    days: Math.floor(ms / 86400000),
    hours: Math.floor((ms % 86400000) / 3600000),
    minutes: Math.floor((ms % 3600000) / 60000),
    seconds: Math.floor((ms % 60000) / 1000),
  };
}

function InfoCard({ children, className = '' }) {
  return (
    <div className={`relative rounded-md border-2 shadow-md px-4 py-3 flex items-center gap-3 ${className}`}
      style={{ background: 'var(--site-card)', borderColor: 'var(--site-featured-border)' }}>
      {children}
    </div>
  );
}

// Baris dua kartu: Event Countdown + What's Our Theme.
export function HighlightsSection({ s }) {
  const { language } = useLanguageStore();
  const events = useSiteStore((st) => st.events);
  const target = s.countdown_target === 'custom'
    ? s.countdown_date
    : pickEvent(events, s.countdown_target === 'event' ? s.countdown_event_id : '')?.event_date;
  const cd = useCountdown(target);
  const parts = [[cd.days, 'DAY'], [cd.hours, 'HRS'], [cd.minutes, 'MIN']];
  if (s.countdown_seconds) parts.push([cd.seconds, 'SEC']);
  const showCd = s.countdown_visible !== false && target;
  const showTheme = s.theme_visible !== false;
  if (!showCd && !showTheme) return null;

  return (
    <section className="max-w-6xl mx-auto px-4 mt-10 grid md:grid-cols-2 gap-6">
      {showCd && (
        <InfoCard>
          {assetUrl(s.countdown_image) && <img src={assetUrl(s.countdown_image)} alt="" className="h-24 md:h-28 w-auto object-contain -my-2" />}
          <div className="flex-1 min-w-0">
            <h3 className="site-d text-2xl md:text-3xl tracking-[0.12em] text-center" style={{ color: 'var(--site-text)' }}>{tx(s.countdown_title, language)}</h3>
            <div className="flex items-center gap-3 mt-2">
              {tx(s.countdown_side, language) && (
                <p className="site-d text-xs md:text-sm uppercase leading-tight max-w-[7rem]" style={{ color: 'var(--site-text)' }}>{tx(s.countdown_side, language)}</p>
              )}
              <div className="flex-1 rounded-full px-4 py-1.5 site-d text-center" style={{ background: 'var(--site-button)', color: 'var(--site-button-text)' }}>
                <div className="text-lg md:text-xl tracking-wider">{parts.map(([v]) => String(v).padStart(2, '0')).join('  :  ')}</div>
                <div className="text-sm md:text-base tracking-wider">{parts.map(([, l]) => l).join(' : ')}</div>
              </div>
            </div>
          </div>
        </InfoCard>
      )}
      {showTheme && (
        <InfoCard>
          <div className="flex-1 min-w-0">
            <h3 className="site-d text-2xl md:text-3xl tracking-[0.12em]" style={{ color: 'var(--site-text)' }}>{tx(s.theme_title, language)}</h3>
            <div className="flex items-center gap-3 mt-2">
              {tx(s.theme_button, language) && (
                <PillButton to={s.theme_link} dark className="site-d text-sm md:text-base leading-tight py-2">{tx(s.theme_button, language)}</PillButton>
              )}
              {tx(s.theme_side, language) && (
                <p className="site-d text-xs md:text-sm uppercase leading-tight text-center max-w-[7rem]" style={{ color: 'var(--site-text)' }}>{tx(s.theme_side, language)}</p>
              )}
            </div>
          </div>
          {assetUrl(s.theme_image) && <img src={assetUrl(s.theme_image)} alt="" className="h-24 md:h-28 w-auto object-contain -my-2" />}
        </InfoCard>
      )}
    </section>
  );
}

function SectionTitle({ title, subtitle }) {
  const { language } = useLanguageStore();
  if (!tx(title, language) && !tx(subtitle, language)) return null;
  return (
    <div className="mb-6">
      {tx(title, language) && <h2 className="site-d text-3xl md:text-4xl tracking-[0.12em]" style={{ color: 'var(--site-text)' }}>{tx(title, language)}</h2>}
      {tx(subtitle, language) && <p className="mt-1 text-base" style={{ color: 'var(--site-text)' }}>{tx(subtitle, language)}</p>}
    </div>
  );
}

export function Panel({ children, className = '' }) {
  return <div className={`rounded-xl shadow-md p-5 md:p-7 ${className}`} style={{ background: 'color-mix(in srgb, var(--site-card) 92%, transparent)' }}>{children}</div>;
}

export function TextSection({ s }) {
  const { language } = useLanguageStore();
  const img = assetUrl(s.image);
  return (
    <section className="max-w-6xl mx-auto px-4 mt-10">
      <Panel>
        <div className={`grid gap-6 items-center ${img ? 'md:grid-cols-2' : ''}`}>
          <div className={img && s.image_side === 'left' ? 'md:order-2' : ''}>
            <SectionTitle title={s.title} />
            <p className="whitespace-pre-line leading-relaxed" style={{ color: 'var(--site-text)' }}>{tx(s.body, language)}</p>
            {tx(s.button, language) && safeHref(s.link) && <PillButton to={s.link} dark className="mt-5">{tx(s.button, language)}</PillButton>}
          </div>
          {img && <img src={img} alt="" className="w-full rounded-lg shadow object-cover max-h-96" />}
        </div>
      </Panel>
    </section>
  );
}

export function CardsSection({ s }) {
  const { language } = useLanguageStore();
  const items = s.items || [];
  return (
    <section className="max-w-6xl mx-auto px-4 mt-10">
      <SectionTitle title={s.title} subtitle={s.subtitle} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {items.map((it, i) => {
          const body = (
            <div className="h-full rounded-lg p-3 shadow-md transition hover:-translate-y-1" style={{ background: 'var(--site-card)' }}>
              {assetUrl(it.image) && <img src={assetUrl(it.image)} alt="" className="w-full aspect-[3/2] object-cover shadow" />}
              <h3 className="site-h text-2xl uppercase tracking-wide mt-3" style={{ color: 'var(--site-text)' }}>{tx(it.title, language)}</h3>
              {tx(it.body, language) && <p className="text-sm mt-1 whitespace-pre-line" style={{ color: 'var(--site-text)' }}>{tx(it.body, language)}</p>}
            </div>
          );
          return safeHref(it.link)
            ? <SiteLink key={it.id || i} to={it.link} className="block">{body}</SiteLink>
            : <div key={it.id || i}>{body}</div>;
        })}
      </div>
    </section>
  );
}

export function EventCtaSection({ s }) {
  const { language } = useLanguageStore();
  const events = useSiteStore((st) => st.events);
  const ev = pickEvent(events, s.event_id);
  return (
    <section className="max-w-6xl mx-auto px-4 mt-10">
      <div className="rounded-xl shadow-lg p-6 md:p-8 flex flex-col md:flex-row items-center gap-6" style={{ background: 'var(--site-featured)' }}>
        {ev?.poster_path && <img src={getImageUrl(ev.poster_path)} alt="" className="w-full md:w-80 aspect-[16/10] object-cover shadow" />}
        <div className="flex-1 text-center md:text-left">
          <h2 className="site-h text-3xl md:text-4xl uppercase tracking-wider" style={{ color: 'var(--site-text)' }}>
            {tx(s.title, language) || eventName(ev, language)}
          </h2>
          {ev && <p className="site-h text-lg mt-1" style={{ color: 'var(--site-text)' }}>{fmtDate(ev.event_date, language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{ev.location ? ` · ${ev.location}` : ''}</p>}
          {tx(s.body, language) && <p className="mt-3 whitespace-pre-line" style={{ color: 'var(--site-text)' }}>{tx(s.body, language)}</p>}
          {ev && tx(s.button, language) && <PillButton to={eventHref(ev, s.button_target)} className="mt-5">{tx(s.button, language)}</PillButton>}
        </div>
      </div>
    </section>
  );
}

export function FaqSection({ s }) {
  const { language } = useLanguageStore();
  const [open, setOpen] = useState(0);
  return (
    <section className="max-w-4xl mx-auto px-4 mt-10">
      <SectionTitle title={s.title} subtitle={s.subtitle} />
      <div className="space-y-3">
        {(s.items || []).map((it, i) => (
          <div key={it.id || i} className="rounded-lg shadow-md overflow-hidden" style={{ background: 'var(--site-card)' }}>
            <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}
              className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left site-h text-xl" style={{ color: 'var(--site-text)' }}>
              {tx(it.q, language)}
              {open === i ? <MinusIcon className="w-5 h-5 shrink-0" /> : <PlusIcon className="w-5 h-5 shrink-0" />}
            </button>
            {open === i && <p className="px-5 pb-5 whitespace-pre-line" style={{ color: 'var(--site-text)' }}>{tx(it.a, language)}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

export function ContactSection({ s }) {
  const rows = [
    s.email && { icon: MailIcon, label: s.email, href: `mailto:${s.email}` },
    s.phone && { icon: PhoneIcon, label: s.phone, href: `tel:${s.phone.replace(/[^\d+]/g, '')}` },
    s.whatsapp && { icon: PhoneIcon, label: `WhatsApp ${s.whatsapp}`, href: `https://wa.me/${s.whatsapp.replace(/\D/g, '').replace(/^0/, '62')}` },
    s.instagram && { icon: InstagramIcon, label: s.instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//, '@').replace(/\/$/, ''), href: s.instagram.startsWith('http') ? s.instagram : `https://instagram.com/${s.instagram.replace(/^@/, '')}` },
    s.address && { icon: MapPinIcon, label: s.address, href: s.maps_url },
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <section className="max-w-4xl mx-auto px-4 mt-10">
      <SectionTitle title={s.title} subtitle={s.subtitle} />
      <Panel className="space-y-4">
        {rows.map((r, i) => {
          const Icon = r.icon;
          const content = (<><Icon className="w-6 h-6 shrink-0" /><span className="site-h text-xl break-words">{r.label}</span></>);
          return safeHref(r.href)
            ? <SiteLink key={i} to={r.href} className="flex items-center gap-3 hover:underline" style={{ color: 'var(--site-text)' }}>{content}</SiteLink>
            : <div key={i} className="flex items-center gap-3" style={{ color: 'var(--site-text)' }}>{content}</div>;
        })}
      </Panel>
    </section>
  );
}

export function GallerySection({ s, full = false }) {
  const { language } = useLanguageStore();
  const [images, setImages] = useState(null);
  useEffect(() => {
    api.get('/gallery').then((r) => setImages(r.data.data || [])).catch(() => setImages([]));
  }, []);
  if (!images || (!images.length && !full)) return null;
  return (
    <section className="max-w-6xl mx-auto px-4 mt-10">
      <SectionTitle title={s.title} subtitle={s.subtitle} />
      {images.length ? (
        <Panel><GalleryGrid images={images} lang={language} limit={full ? undefined : Number(s.limit) || 8} /></Panel>
      ) : (
        <p className="site-h text-xl text-center py-10" style={{ color: 'var(--site-muted)' }}>{language === 'en' ? 'No photos yet.' : 'Belum ada foto.'}</p>
      )}
      {!full && tx(s.button, language) && images.length > (Number(s.limit) || 8) && (
        <div className="text-center mt-5"><PillButton to="/gallery" dark>{tx(s.button, language)}</PillButton></div>
      )}
    </section>
  );
}

export function EventsSection({ s }) {
  const { language } = useLanguageStore();
  const events = useSiteStore((st) => st.events);
  return (
    <section className="max-w-6xl mx-auto px-4 mt-10">
      <SectionTitle title={s.title} subtitle={s.subtitle} />
      {events.length ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {events.map((e) => (
            <SiteLink key={e.id} to={`/events/${e.slug}`} className="block rounded-lg p-3 shadow-md transition hover:-translate-y-1" style={{ background: 'var(--site-card)' }}>
              <div className="aspect-[3/2] bg-slate-300 overflow-hidden shadow">
                {e.poster_path && <img src={getImageUrl(e.poster_path)} alt="" className="w-full h-full object-cover" />}
              </div>
              <h3 className="site-h text-2xl uppercase tracking-wide mt-3" style={{ color: 'var(--site-text)' }}>{eventName(e, language)}</h3>
              <p className="site-h text-base" style={{ color: 'var(--site-muted)' }}>{fmtDate(e.event_date, language)}{e.location ? ` · ${e.location}` : ''}</p>
            </SiteLink>
          ))}
        </div>
      ) : (
        <p className="site-h text-xl text-center py-10" style={{ color: 'var(--site-muted)' }}>{language === 'en' ? 'No events yet.' : 'Belum ada event.'}</p>
      )}
    </section>
  );
}

const RENDERERS = {
  hero: HeroSection,
  upcoming: UpcomingSection,
  highlights: HighlightsSection,
  text: TextSection,
  cards: CardsSection,
  event_cta: EventCtaSection,
  faq: FaqSection,
  contact: ContactSection,
  gallery: GallerySection,
  events: EventsSection,
};

// Render daftar section halaman sesuai urutan & visibilitas dari admin.
export function PageSections({ page }) {
  const site = useSiteStore((st) => st.site);
  const sections = site.pages?.[page]?.sections || [];
  return sections
    .filter((s) => s && s.visible !== false && RENDERERS[s.type])
    .map((s) => {
      const C = RENDERERS[s.type];
      return <C key={s.id} s={s} />;
    });
}
