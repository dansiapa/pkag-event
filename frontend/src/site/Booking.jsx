import { CalendarIcon, MapPinIcon, UserIcon, CheckIcon } from '../components/icons';
import { useLanguageStore } from '../hooks/useLanguage';
import { getImageUrl } from '../utils/imageUrl';
import { useSiteStore } from './useSite';
import { tx, fillTemplate, safeHref, assetUrl } from './helpers';
import { Doodle, SiteLink } from './SiteShell';

const eventName = (e, lang) => (lang === 'en' ? e?.name_en || e?.name_id : e?.name_id || e?.name_en) || '';

// Pengaturan per event (Admin → Tampilan Website → Halaman Booking).
export function useBookingConfig(event) {
  const booking = useSiteStore((s) => s.site.booking) || {};
  const per = (event && booking.events?.[String(event.id)]) || {};
  return { booking, per };
}

// YouTube/Vimeo → embed; file video → <video>; selain itu gambar.
function Media({ url, fallback, alt }) {
  const u = String(url || '').trim();
  const yt = u.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) {
    return <iframe className="w-full h-full" src={`https://www.youtube-nocookie.com/embed/${yt[1]}`} title={alt}
      allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen />;
  }
  const vm = u.match(/vimeo\.com\/(\d+)/);
  if (vm) return <iframe className="w-full h-full" src={`https://player.vimeo.com/video/${vm[1]}`} title={alt} allowFullScreen />;
  if (/^https?:\/\/.+\.(mp4|webm)(\?|$)/i.test(u)) return <video className="w-full h-full object-cover" src={u} controls playsInline />;
  const img = assetUrl(u) || fallback;
  if (img) return <img src={img} alt={alt} className="w-full h-full object-cover" />;
  return (
    <div className="w-full h-full flex items-center justify-center p-6 text-center" style={{ background: 'var(--site-featured)' }}>
      <span className="site-d text-3xl md:text-4xl tracking-[0.1em] uppercase" style={{ color: 'var(--site-text)' }}>{alt}</span>
    </div>
  );
}

function fmtWhen(event, lang) {
  const loc = lang === 'en' ? 'en-GB' : 'id-ID';
  const opts = { timeZone: 'Asia/Jakarta' };
  try {
    const start = new Date(event.event_date);
    const day = start.toLocaleDateString(loc, { ...opts, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const t = (d) => d.toLocaleTimeString(loc, { ...opts, hour: '2-digit', minute: '2-digit' }).replace(':', '.');
    const end = event.event_end_date ? new Date(event.event_end_date) : null;
    return { day, time: end ? `${t(start)}-${t(end)}` : t(start) };
  } catch {
    return { day: '', time: '' };
  }
}

/**
 * Kerangka halaman booking/detail event sesuai desain:
 * judul "(Nama Event) BOOK YOUR SEAT!", kiri media + info, kanan konten (form).
 */
export function BookingLayout({ event, title, kicker, children, aside }) {
  const { language } = useLanguageStore();
  const { booking, per } = useBookingConfig(event);
  const name = eventName(event, language);
  const when = fmtWhen(event, language);
  const dress = tx(per.dress_code, language);
  const maps = safeHref(event.location_url);

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-10 pt-8 pb-4">
      <div className="relative inline-block">
        <p className="site-h text-xl md:text-2xl" style={{ color: 'var(--site-text)' }}>
          {kicker !== undefined ? kicker : fillTemplate(tx(booking.kicker, language), { event: name })}
        </p>
        <h1 className="site-h text-4xl sm:text-5xl md:text-6xl font-bold leading-tight" style={{ color: 'var(--site-text)' }}>
          {title || tx(booking.title, language)}
        </h1>
        <Doodle className="absolute -right-16 top-0 w-14 h-12 hidden sm:block" flip />
      </div>
      {tx(booking.subtitle, language) && (
        <p className="site-h text-sm md:text-base" style={{ color: 'var(--site-text)' }}>{tx(booking.subtitle, language)}</p>
      )}

      <div className="grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)] gap-6 lg:gap-8 mt-6">
        <div className="space-y-3">
          <div className="aspect-[16/10] rounded-xl overflow-hidden shadow-md bg-white flex items-center justify-center">
            <Media url={per.media_url} fallback={getImageUrl(event.poster_path)} alt={name} />
          </div>
          <div className="rounded-lg border-2 px-4 py-3 space-y-3 shadow-sm" style={{ background: 'var(--site-card)', borderColor: 'var(--site-featured-border)' }}>
            <div className="flex items-start gap-3">
              <CalendarIcon className="w-7 h-7 shrink-0 text-red-500" />
              <p className="site-h text-xl leading-tight" style={{ color: 'var(--site-text)' }}>{when.day}<br />{when.time}</p>
            </div>
            {dress && (
              <div className="flex items-start gap-3">
                <UserIcon className="w-7 h-7 shrink-0 text-pink-500" />
                <p className="site-h text-xl leading-tight whitespace-pre-line" style={{ color: 'var(--site-text)' }}>{dress}</p>
              </div>
            )}
            {event.location && (
              <div className="flex items-start gap-3">
                <MapPinIcon className="w-7 h-7 shrink-0 text-emerald-600" />
                <div className="site-h leading-tight" style={{ color: 'var(--site-text)' }}>
                  <p className="text-xl">{event.location}</p>
                  {maps && (
                    <a href={maps} target="_blank" rel="noopener noreferrer" className="text-sm underline" style={{ color: 'var(--site-muted)' }}>
                      ({language === 'en' ? 'see on Google Maps' : 'lihat di Google Maps'})
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
          {aside}
        </div>
        <div>{children}</div>
      </div>
    </div>
  );
}

// Kotak "Ticket Booking Information" (teks per event, atau bawaan).
export function BookingInfo({ event }) {
  const { language } = useLanguageStore();
  const { booking, per } = useBookingConfig(event);
  const text = tx(per.info, language) || tx(booking.info, language);
  if (!text) return null;
  return (
    <div>
      <p className="site-h text-xl font-bold mb-1.5" style={{ color: 'var(--site-text)' }}>{tx(booking.info_title, language)}</p>
      <div className="rounded-xl px-4 py-3 whitespace-pre-line text-sm" style={{ background: 'var(--site-input)', color: 'var(--site-text)' }}>{text}</div>
    </div>
  );
}

export function bookingConsents(booking) {
  return (booking?.consents || []).filter((c) => c && c.visible !== false && (c.label?.id || c.label?.en || typeof c.label === 'string'));
}

// Centang persetujuan (mis. "Understood the ticket flow", "Privacy Policy").
export function BookingConsents({ value = [], onChange, error }) {
  const { language } = useLanguageStore();
  const booking = useSiteStore((s) => s.site.booking);
  const items = bookingConsents(booking);
  if (!items.length) return null;
  return (
    <div className="space-y-1.5">
      {items.map((c, i) => {
        const checked = !!value[i];
        const link = safeHref(c.link);
        return (
          <div key={c.id || i} className="flex items-center gap-2">
            <button type="button" role="checkbox" aria-checked={checked}
              onClick={() => { const next = [...value]; next[i] = !checked; onChange(next); }}
              className="w-6 h-6 rounded border-2 flex items-center justify-center shrink-0"
              style={{ borderColor: 'var(--site-text)', background: checked ? 'var(--site-button)' : 'transparent' }}>
              {checked && <span style={{ color: 'var(--site-button-text)' }}><CheckIcon className="w-4 h-4" /></span>}
            </button>
            <span className="site-h text-xl" style={{ color: 'var(--site-text)' }}>
              {link ? <SiteLink to={link} className="underline">{tx(c.label, language)}</SiteLink> : tx(c.label, language)}
            </span>
          </div>
        );
      })}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

export const allConsentsChecked = (booking, value = []) =>
  bookingConsents(booking).every((_, i) => !!value[i]);

export function SiteSubmit({ loading, children, disabled }) {
  return (
    <button type="submit" disabled={loading || disabled}
      className="site-h w-full sm:w-auto sm:ml-auto sm:flex px-8 py-3 rounded-lg text-2xl uppercase tracking-wide shadow-md hover:brightness-110 disabled:opacity-60 transition"
      style={{ background: 'var(--site-button)', color: 'var(--site-button-text)' }}>
      {loading ? '...' : children}
    </button>
  );
}
