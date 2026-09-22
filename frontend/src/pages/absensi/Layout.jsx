import { useState, useEffect } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboardIcon, UsersIcon, MapPinIcon, ClipboardListIcon,
  BarChartIcon, ShieldIcon, QrCodeIcon, LogOutIcon, MenuIcon, XIcon, ScanLineIcon,
} from '../../components/icons';
import { useAbsensiAuthStore } from '../../hooks/useAbsensiAuth';
import { wibNowTime } from '../../utils/wib';

// Menu modul absensi (terpisah dari menu /admin aplikasi event)
const menuItems = [
  { path: '/absensi', icon: LayoutDashboardIcon, label: 'Dashboard', roles: ['admin', 'koordinator'] },
  { path: '/absensi/members', icon: UsersIcon, label: 'Anggota', roles: ['admin', 'koordinator'] },
  { path: '/absensi/points', icon: MapPinIcon, label: 'Titik & Barcode', roles: ['admin', 'koordinator'] },
  { path: '/absensi/attendance', icon: ClipboardListIcon, label: 'Kehadiran', roles: ['admin', 'koordinator'] },
  { path: '/absensi/reports', icon: BarChartIcon, label: 'Laporan', roles: ['admin', 'koordinator'] },
  { path: '/absensi/users', icon: ShieldIcon, label: 'Pengguna', roles: ['admin'] },
];

const roleDisplay = {
  admin: 'Admin Absensi',
  koordinator: 'Koordinator',
  anggota: 'Anggota',
};

export default function AbsensiLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
    await logout();
    navigate('/absensi/login', { replace: true });
  };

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
        <span className="text-white/70 text-xs font-mono">{clock}</span>
      </div>

      {sidebarOpen && (
        <div onClick={() => setSidebarOpen(false)} className="lg:hidden fixed inset-0 bg-black/50 z-40" />
      )}

      <aside className={`fixed top-0 left-0 h-full w-64 bg-[#002B5C] z-50 transform transition-transform lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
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

        <nav className="px-3 mt-2 space-y-1">
          {items.map((item) => (
            <Link key={item.path} to={item.path} onClick={() => setSidebarOpen(false)} className={linkClass(isActive(item.path))}>
              <item.icon className="w-5 h-5" />
              <span>{item.label}</span>
            </Link>
          ))}

          <div className="pt-4 mt-4 border-t border-white/10">
            <Link to="/absensi/scan" onClick={() => setSidebarOpen(false)} className={linkClass(location.pathname === '/absensi/scan')}>
              <ScanLineIcon className="w-5 h-5" />
              <span>Scan Absensi</span>
            </Link>
            <Link to="/absensi/saya" onClick={() => setSidebarOpen(false)} className={linkClass(location.pathname === '/absensi/saya')}>
              <QrCodeIcon className="w-5 h-5" />
              <span>Absensi Saya</span>
            </Link>
          </div>
        </nav>
      </aside>

      <main className="lg:ml-64 pt-14 lg:pt-0 min-h-screen">
        <div className="p-4 lg:p-6">
          <Outlet context={{ role }} />
        </div>
      </main>
    </div>
  );
}
