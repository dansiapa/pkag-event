import { useState, useEffect, useRef } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboardIcon, CalendarIcon, ImageIcon, UsersIcon, SettingsIcon, LogOutIcon, MenuIcon, XIcon, QrCodeIcon, ClipboardListIcon, PaletteIcon, FileTextIcon, MailIcon, UtensilsIcon } from '../../components/icons';
import { useAuthStore } from '../../hooks/useAuth';

// Auto-logout jika tidak ada aktivitas (selaras dengan sesi server 5 menit).
const IDLE_MINUTES = 5;
const IDLE_MS = IDLE_MINUTES * 60 * 1000;

// Menu items with role access
// admin: full access, officer: view only, usher: scanner only
const allMenuItems = [
  { path: '/admin', icon: LayoutDashboardIcon, label: 'Dashboard', roles: ['admin', 'officer'] },
  { path: '/admin/events', icon: CalendarIcon, label: 'Event', roles: ['admin', 'officer'] },
  { path: '/admin/consumption', icon: UtensilsIcon, label: 'Konsumsi', roles: ['admin'] },
  { path: '/admin/email-prefixes', icon: MailIcon, label: 'Prefix Email', roles: ['admin'] },
  { path: '/admin/registrations', icon: ClipboardListIcon, label: 'Pendaftaran', roles: ['admin', 'officer'] },
  { path: '/admin/forms', icon: FileTextIcon, label: 'Forms', roles: ['admin', 'officer'] },
  { path: '/admin/gallery', icon: ImageIcon, label: 'Galeri', roles: ['admin', 'officer'] },
  { path: '/admin/users', icon: UsersIcon, label: 'Pengguna', roles: ['admin'] },
  { path: '/admin/site', icon: PaletteIcon, label: 'Tampilan Website', roles: ['admin'] },
  { path: '/admin/settings', icon: SettingsIcon, label: 'Pengaturan', roles: ['admin'] },
];

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();

  const userRole = user?.role || 'usher';
  const isAdmin = userRole === 'admin';
  
  // Filter menu based on user role
  const menuItems = allMenuItems.filter(item => item.roles.includes(userRole));

  // Tunggu POST /auth/logout selesai supaya sesi di server benar-benar dicabut
  // sebelum pindah halaman (tidak hanya cleaning state di browser).
  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setSidebarOpen(false);
      navigate('/admin/login', { replace: true });
    }
  };

  // Auto-logout setelah IDLE_MINUTES tanpa aktivitas (mouse/keys/scroll/touch/click).
  // Server juga menegakkan hal yang sama, ini untuk UX proaktif di sisi klien.
  const idleTimer = useRef(null);
  useEffect(() => {
    const doIdleLogout = async () => {
      try { await logout(); } catch { /* abaikan */ }
      navigate('/admin/login', { replace: true });
    };
    const reset = () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(doIdleLogout, IDLE_MS);
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach(ev => window.addEventListener(ev, reset, { passive: true }));
    reset(); // mulai hitung saat mount
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      events.forEach(ev => window.removeEventListener(ev, reset));
    };
  }, [logout, navigate]);

  const isActive = (path) => {
    if (path === '/admin') return location.pathname === '/admin';
    return location.pathname.startsWith(path);
  };

  // Role display name
  const roleDisplay = {
    admin: 'Administrator',
    officer: 'Officer',
    usher: 'Usher'
  };

  return (
    <div className="min-h-screen bg-[#f5f5f5]">
      {/* Mobile Header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 h-14 bg-[#002B5C] z-40 flex items-center px-4">
        <button onClick={() => setSidebarOpen(true)} className="p-2 text-white hover:bg-white/10 rounded-lg transition-colors">
          <MenuIcon className="w-5 h-5" />
        </button>
        <span className="ml-3 font-bold text-white">PKAG Admin</span>
        <div className="ml-auto flex items-center gap-1">
          <Link
            to="/officer/scanner"
            className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            title="Scanner"
          >
            <QrCodeIcon className="w-5 h-5" />
          </Link>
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

      {/* Sidebar Overlay */}
      {sidebarOpen && (
        <div onClick={() => setSidebarOpen(false)} className="lg:hidden fixed inset-0 bg-black/50 z-40" />
      )}

      {/* Sidebar — flex column: nav di tengah bisa di-scroll, blok user + logout
          tetap menempel di bawah sehingga tidak pernah tertutup menu. */}
      <aside className={`fixed top-0 left-0 h-full w-64 bg-[#002B5C] z-50 flex flex-col transform transition-transform lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        {/* Red accent line */}
        <div className="h-1 bg-[#E31937]" />
        
        <div className="p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center">
              <span className="text-[#002B5C] font-bold">P</span>
            </div>
            <span className="font-bold text-white">PKAG Admin</span>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-white/70 hover:text-white rounded transition-colors">
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        <nav className="px-3 mt-2 space-y-1 flex-1 overflow-y-auto">
          {menuItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all duration-200 ${
                isActive(item.path)
                  ? 'bg-white/20 text-white'
                  : 'text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              <item.icon className="w-5 h-5" />
              <span>{item.label}</span>
            </Link>
          ))}
          
          <div className="pt-4 mt-4 border-t border-white/10">
            <Link
              to="/officer/scanner"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all duration-200 ${
                location.pathname === '/officer/scanner'
                  ? 'bg-white/20 text-white'
                  : 'text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              <QrCodeIcon className="w-5 h-5" />
              <span>Scanner</span>
            </Link>
          </div>
        </nav>

        <div className="shrink-0 p-4 border-t border-white/10 bg-[#002B5C]">
          <div className="flex items-center gap-3 px-3 py-2 mb-2">
            <div className="w-10 h-10 bg-[#E31937] rounded-full flex items-center justify-center">
              <span className="text-white font-semibold">{user?.fullName?.[0] || 'A'}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-sm font-medium truncate">{user?.fullName || 'Admin'}</p>
              <p className="text-white/50 text-xs">{roleDisplay[userRole] || userRole}</p>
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

      {/* Main Content */}
      <main className="lg:ml-64 pt-14 lg:pt-0 min-h-screen">
        <div className="p-4 lg:p-6">
          <Outlet context={{ isAdmin, userRole }} />
        </div>
      </main>
    </div>
  );
}
