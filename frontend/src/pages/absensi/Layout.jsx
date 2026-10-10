import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboardIcon, UsersIcon, ClipboardListIcon,
  BarChartIcon, ShieldIcon, QrCodeIcon, LogOutIcon, MenuIcon, XIcon, ScanLineIcon,
  FileTextIcon, UtensilsIcon,
} from '../../components/icons';
import { useAbsensiAuthStore } from '../../hooks/useAbsensiAuth';
import { wibNowTime } from '../../utils/wib';

// Menu modul absensi — hanya fitur operasional yang dipakai:
// Dashboard, Anggota, Form Absensi, Konsumsi (+barcode), Laporan Absensi,
// Laporan Konsumsi, Pengguna (UAM). Barcode Absensi & Kehadiran (basis titik
// scan absensi_points) tidak dipakai — kehadiran via Form Absensi.
const menuItems = [
  { path: '/absensi', icon: LayoutDashboardIcon, label: 'Dashboard', roles: ['admin', 'koordinator'] },
  { path: '/absensi/members', icon: UsersIcon, label: 'Anggota', roles: ['admin', 'koordinator'] },
  { path: '/absensi/attendance-forms', icon: FileTextIcon, label: 'Form Absensi', roles: ['admin', 'koordinator'] },
  { path: '/absensi/consumption', icon: UtensilsIcon, label: 'Konsumsi', roles: ['admin', 'koordinator'] },
  { path: '/absensi/reports', icon: BarChartIcon, label: 'Laporan Absensi', roles: ['admin', 'koordinator'] },
  { path: '/absensi/reports-consumption', icon: ClipboardListIcon, label: 'Laporan Konsumsi', roles: ['admin', 'koordinator'] },
  { path: '/absensi/users', icon: ShieldIcon, label: 'Pengguna', roles: ['admin'] },
];

const roleDisplay = {
  admin: 'Admin Absensi',
  koordinator: 'Koordinator',
  anggota: 'Anggota',
};

export default function AbsensiLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [clock, setClock] = useState(wibNowTime());
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAbsensiAuthStore();

  const role = user?.role || 'anggota';
  const items = menuItems.filter((item) => item.roles.includes(role));

  // Jam WIB berjalan — agar panitia selalu melihat waktu resmi absensi
  useEffect(() => {
    const timer = setInterval(() => setClock(wibNowTime()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setSidebarOpen(false);
      navigate('/absensi/login', { replace: true });
    }
  };

  // Auto-logout setelah 5 menit tanpa aktivitas (selaras sesi server).
  // Halaman Scan/Saya/FormFill tanpa sidebar ikut dijaga oleh AbsensiIdleGuard
  // di App.jsx — blok ini menjaga area staff (dengan sidebar).
  const idleTimer = useRef(null);
  useEffect(() => {
    const doIdleLogout = async () => {
      try { await logout(); } catch { /* abaikan */ }
      navigate('/absensi/login', { replace: true });
    };
    const reset = () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(doIdleLogout, 5 * 60 * 1000);
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [logout, navigate]);

  // Logout otomatis saat deploy baru terdeteksi (bundle index.html berubah).
  // Cek tiap 60 detik: bila URL bundle JS berbeda -> sesi lama tidak valid.
  useEffect(() => {
    let stop = false;
    const check = async () => {
      try {
        const res = await fetch('/absensi/login', { cache: 'no-store' });
        if (stop) return;
        // Sederhana & andal: bila server deploy ulang, Vercel mengubah
        // isi index.html (hash bundle). Kita simpan snapshot pertama.
        const text = await res.text();
        const m = text.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
        const cur = m ? m[0] : text.slice(0, 200);
        const prev = window.__pkagAbsensiHtmlHash;
        if (!prev) { window.__pkagAbsensiHtmlHash = cur; return; }
        if (prev !== cur) {
          try { await logout(); } catch { /* abaikan */ }
          navigate('/absensi/login', { replace: true });
        }
      } catch { /* offline -> abaikan */ }
    };
    const t = setInterval(check, 60 * 1000);
    return () => { stop = true; clearInterval(t); };
  }, [logout, navigate]);

  const isActive = (path) => {
    if (path === '/absensi') return location.pathname === '/absensi';
    return location.pathname.startsWith(path);
  };

  const linkClass = (active) =>
    `flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all duration-200 ${
      active ? 'bg-white/20 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <div className="min-h-screen bg-[#f5f5f5]">
      {/* Header mobile */}
      <div className="lg:hidden fixed top-0 left-0 right-0 h-14 bg-[#002B5C] z-40 flex items-center px-4 justify-between">
        <button
          onClick={() => setSidebarOpen(true)}
          className="p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
          aria-label="Buka menu"
        >
          <MenuIcon className="w-5 h-5" />
        </button>
        <span className="font-bold text-white">Absensi PKAG</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-white/70 text-xs font-mono">{clock}</span>
          {/* Tombol logout langsung di header agar mudah dijangkau di HP */}
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="p-2 text-white/80 hover:text-white hover:bg-[#E31937] rounded-lg transition-colors disabled:opacity-50"
            title="Keluar"
            aria-label="Keluar"
          >
            <LogOutIcon className="w-5 h-5" />
          </button>
        </div>
      </div>

      {sidebarOpen && (
        <div onClick={() => setSidebarOpen(false)} className="lg:hidden fixed inset-0 bg-black/50 z-40" />
      )}

      <aside className={`fixed top-0 left-0 h-full w-64 bg-[#002B5C] z-50 flex flex-col transform transition-transform lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-1 bg-[#E31937]" />

        <div className="p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center">
              <span className="text-[#002B5C] font-bold">A</span>
            </div>
            <div>
              <span className="font-bold text-white block leading-tight">Absensi PKAG</span>
              <span className="text-white/50 text-[10px] font-mono">{clock} WIB</span>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-white/70 hover:text-white rounded transition-colors"
            aria-label="Tutup menu"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        <nav className="px-3 mt-2 space-y-1 flex-1 overflow-y-auto">
          {items.map((item) => (
            <Link key={item.path} to={item.path} onClick={() => setSidebarOpen(false)} className={linkClass(isActive(item.path))}>
              <item.icon className="w-5 h-5" />
              <span>{item.label}</span>
            </Link>
          ))}

          <div className="pt-4 mt-4 border-t border-white/10">
            <Link to="/absensi/scan" onClick={() => setSidebarOpen(false)} className={linkClass(location.pathname === '/absensi/scan')}>
              <ScanLineIcon className="w-5 h-5" />
              <span>Scan Konsumsi</span>
            </Link>
            <Link to="/absensi/saya" onClick={() => setSidebarOpen(false)} className={linkClass(location.pathname === '/absensi/saya')}>
              <QrCodeIcon className="w-5 h-5" />
              <span>Absensi Saya</span>
            </Link>
          </div>
        </nav>

        {/* Profil pengguna + tombol logout (menempel di bawah sidebar) */}
        <div className="shrink-0 p-4 border-t border-white/10 bg-[#002B5C]">
          <div className="flex items-center gap-3 px-3 py-2 mb-2">
            <div className="w-10 h-10 bg-[#E31937] rounded-full flex items-center justify-center flex-shrink-0">
              <span className="text-white font-semibold">
                {(user?.full_name || user?.name || 'A').charAt(0).toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-sm font-medium truncate">
                {user?.full_name || user?.name || 'Pengguna'}
              </p>
              <p className="text-white/50 text-xs">{roleDisplay[role] || role}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex items-center gap-3 w-full px-4 py-2.5 text-sm font-medium text-white/70 hover:bg-[#E31937] hover:text-white rounded-lg transition-all duration-200 disabled:opacity-50"
          >
            <LogOutIcon className="w-5 h-5" />
            <span>{loggingOut ? 'Memproses...' : 'Keluar'}</span>
          </button>
        </div>
      </aside>

      <main className="lg:ml-64 pt-14 lg:pt-0 min-h-screen">
        <div className="p-4 lg:p-6">
          {children}
        </div>
      </main>
    </div>
  );
}
