import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MenuIcon, XIcon } from '../components/icons';
import { Loading } from '../components/ui';
import { SnowfallAnimation, ConfettiAnimation, FireworksAnimation } from '../components/ThemeAnimations';
import { useLanguageStore } from '../hooks/useLanguage';
import { useSiteStore, exitPreview } from './useSite';
import { tx, assetUrl, safeHref, isExternal, fontStack } from './helpers';

// Muat font Google & @font-face untuk font unggahan (sekali per family).
function useSiteFonts(fonts) {
  const key = JSON.stringify(fonts || {});
  useEffect(() => {
    const list = Object.values(fonts || {});
    const google = [...new Set(list.filter((f) => f?.source !== 'upload' && f?.family).map((f) => f.family))];
    if (google.length) {
      const id = 'site-google-fonts';
      const href = `https://fonts.googleapis.com/css2?${google
        .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;700`)
        .join('&')}&display=swap`;
      let link = document.getElementById(id);
      if (!link) {
        link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        document.head.appendChild(link);
      }
      if (link.href !== href) link.href = href;
    }
    const uploads = list.filter((f) => f?.source === 'upload' && f.asset);
    let style = document.getElementById('site-upload-fonts');
    if (!style) {
      style = document.createElement('style');
      style.id = 'site-upload-fonts';
      document.head.appendChild(style);
    }
    style.textContent = uploads
      .map((f) => `@font-face{font-family:"site-font-${f.asset.replace(/^asset:/, '')}";src:url("${assetUrl(f.asset)}");font-display:swap;}`)
      .join('\n');
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function siteVars(site) {
  const c = site.colors || {};
  return {
    '--site-font-heading': fontStack(site.fonts?.heading, 'cursive, system-ui, sans-serif'),
    '--site-font-display': fontStack(site.fonts?.display, 'cursive, system-ui, sans-serif'),
    '--site-font-body': fontStack(site.fonts?.body, 'system-ui, sans-serif'),
    '--site-text': c.text,
    '--site-muted': c.muted,
    '--site-button': c.button,
    '--site-button-text': c.buttonText,
    '--site-pill': c.pill,
    '--site-pill-text': c.pillText,
    '--site-accent': c.accent,
    '--site-nav': c.nav,
    '--site-nav-active': c.navActive,
    '--site-card': c.card,
    '--site-featured': c.featured,
    '--site-featured-border': c.featuredBorder,
    '--site-input': c.input,
  };
}

// Latar: gradient | swirl (pita melengkung) | solid | image.
function Background({ bg }) {
  const type = bg?.type || 'gradient';
  const g = bg?.gradient || [];
  let style = {};
  if (type === 'gradient') {
    style = { background: `radial-gradient(ellipse at 15% 85%, ${g[1] || '#F8EDB8'} 0%, transparent 45%), linear-gradient(120deg, ${g[0] || '#9CCBF5'} 0%, ${g[1] || '#F8EDB8'} 45%, ${g[2] || g[0] || '#A6D3F7'} 100%)` };
  } else if (type === 'image' && bg.image) {
    style = { backgroundImage: `url("${assetUrl(bg.image)}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
  } else {
    style = { background: bg?.solid || '#FBEFCF' };
  }
  return (
    <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden" style={style}>
      {type === 'swirl' && (
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <g fill="none" stroke={bg.swirl || '#8FD3E0'} strokeLinecap="round" opacity="0.75">
            <path d="M-80 260 C 120 120, 260 420, 120 620 S -40 980, 260 940" strokeWidth="110" />
            <path d="M420 -60 C 380 140, 640 160, 700 40 S 900 -80, 860 120 C 820 300, 1000 380, 1120 300" strokeWidth="95" />
            <path d="M760 980 C 820 760, 1100 820, 1180 640 S 1500 520, 1420 300" strokeWidth="120" />
            <path d="M1500 120 C 1380 220, 1460 420, 1360 520" strokeWidth="80" />
          </g>
        </svg>
      )}
      {Number(bg?.overlay) > 0 && <div className="absolute inset-0 bg-white" style={{ opacity: Number(bg.overlay) / 100 }} />}
    </div>
  );
}

// Coretan "sinar" kuning seperti di desain.
export function Doodle({ className = '', flip = false }) {
  const show = useSiteStore((s) => s.site.background?.doodles !== false);
  if (!show) return null;
  return (
    <svg className={`pointer-events-none ${className}`} viewBox="0 0 80 60" fill="none" aria-hidden
      style={{ transform: flip ? 'scaleX(-1)' : undefined }}>
      <g stroke="var(--site-accent)" strokeWidth="4" strokeLinecap="round">
        <path d="M10 50 L30 40" /><path d="M14 30 L34 30" /><path d="M20 10 L36 22" />
      </g>
    </svg>
  );
}

export function SiteLink({ to, className = '', children, onClick, style }) {
  const href = safeHref(to);
  if (!href) return <span className={className} style={style}>{children}</span>;
  if (isExternal(href)) {
    return <a href={href} className={className} style={style} target="_blank" rel="noopener noreferrer" onClick={onClick}>{children}</a>;
  }
  return <Link to={href} className={className} style={style} onClick={onClick}>{children}</Link>;
}

function SiteNavbar({ site }) {
  const [open, setOpen] = useState(false);
  const { language, setLanguage } = useLanguageStore();
  const location = useLocation();
  const items = (site.nav?.items || []).filter((i) => i.visible !== false);
  const logo = assetUrl(site.nav?.logo) || '/pkag-logo.png';
  const isActive = (to) => {
    const href = safeHref(to);
    if (!href || isExternal(href)) return false;
    if (href === '/') return location.pathname === '/' || location.pathname.startsWith('/events');
    return location.pathname.startsWith(href);
  };

  return (
    <nav className="sticky top-0 z-50 shadow-sm" style={{ background: 'var(--site-nav)' }}>
      <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center shrink-0">
          <img src={logo} alt="PKAG" className="h-12 md:h-14 w-auto object-contain" />
        </Link>
        <div className="hidden md:flex items-center gap-2 lg:gap-4">
          {items.map((item) => (
            <SiteLink key={item.id} to={item.to}
              className={`site-h px-4 lg:px-6 py-2 rounded-full text-base lg:text-lg tracking-wide uppercase transition-all ${isActive(item.to) ? 'shadow-md' : 'hover:bg-white/40'}`}
              style={{ color: 'var(--site-text)', background: isActive(item.to) ? 'var(--site-nav-active)' : undefined }}>
              {tx(item.label, language)}
            </SiteLink>
          ))}
          {site.nav?.show_language !== false && (
            <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Bahasa"
              className="site-h ml-2 bg-transparent text-base cursor-pointer focus:outline-none" style={{ color: 'var(--site-text)' }}>
              <option value="id">ID</option>
              <option value="en">EN</option>
            </select>
          )}
        </div>
        <button className="md:hidden p-2 rounded-lg" style={{ color: 'var(--site-text)' }} onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <XIcon className="w-6 h-6" /> : <MenuIcon className="w-6 h-6" />}
        </button>
      </div>
      {open && (
        <div className="md:hidden px-4 pb-4 flex flex-col gap-1">
          {items.map((item) => (
            <SiteLink key={item.id} to={item.to} onClick={() => setOpen(false)}
              className="site-h px-4 py-3 rounded-xl uppercase text-lg"
              style={{ color: 'var(--site-text)', background: isActive(item.to) ? 'var(--site-nav-active)' : undefined }}>
              {tx(item.label, language)}
            </SiteLink>
          ))}
          {site.nav?.show_language !== false && (
            <select value={language} onChange={(e) => setLanguage(e.target.value)}
              className="site-h mt-2 px-3 py-2 rounded-xl bg-white/60 text-base" style={{ color: 'var(--site-text)' }}>
              <option value="id">Bahasa Indonesia</option>
              <option value="en">English</option>
            </select>
          )}
        </div>
      )}
    </nav>
  );
}

function SiteFooter({ site }) {
  const { language } = useLanguageStore();
  if (site.footer?.visible === false) return null;
  return (
    <footer className="mt-16 py-6 text-center site-h text-base" style={{ color: 'var(--site-text)', background: 'color-mix(in srgb, var(--site-nav) 70%, transparent)' }}>
      {tx(site.footer?.text, language, '© PKAG ASTRA')} · {new Date().getFullYear()}
    </footer>
  );
}

// Kerangka semua halaman publik: font, warna, latar, menu, footer.
export default function SiteShell({ children, footer = true, title = '' }) {
  const { site, loaded, load, preview, settings } = useSiteStore();
  const { language } = useLanguageStore();
  useEffect(() => { load(); }, [load]);
  useSiteFonts(site.fonts);

  // Judul tab: Pengaturan → browser_title / site_name (+ judul halaman).
  useEffect(() => {
    const base = tx(settings.browser_title, language) || tx(settings.site_name, language) || 'PKAG Event';
    document.title = title ? `${title} - ${base}` : base;
  }, [settings, language, title]);

  if (!loaded) {
    return <div className="min-h-screen flex items-center justify-center"><Loading size="lg" /></div>;
  }

  return (
    <div className="site-shell relative min-h-screen isolate" style={{ ...siteVars(site), backgroundColor: site.background?.solid || undefined }}>
      <Background bg={site.background} />
      {site.background?.animation === 'snow' && <SnowfallAnimation />}
      {site.background?.animation === 'confetti' && <ConfettiAnimation colors={[site.colors.accent, site.colors.featured, site.colors.button]} />}
      {site.background?.animation === 'fireworks' && <FireworksAnimation colors={[site.colors.accent, site.colors.featured, site.colors.button]} />}
      {preview && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 rounded-full bg-black/80 text-white text-sm px-4 py-2 shadow-lg">
          Mode pratinjau (belum disimpan)
          <button onClick={exitPreview} className="underline font-semibold">Keluar</button>
        </div>
      )}
      <SiteNavbar site={site} />
      <main>{children}</main>
      {footer && <SiteFooter site={site} />}
    </div>
  );
}
