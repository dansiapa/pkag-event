import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboardIcon, CalendarIcon, ImageIcon, UsersIcon, SettingsIcon, LogOutIcon, MenuIcon, XIcon, QrCodeIcon, ClipboardListIcon, PaletteIcon, FileTextIcon, MailIcon, UtensilsIcon } from '../../components/icons';
import { useAuthStore } from '../../hooks/useAuth';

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
  { path: '/admin/theme', icon: PaletteIcon, label: 'Tema', roles: ['admin'] },
  { path: '/admin/settings', icon: SettingsIcon, label: 'Pengaturan', roles: ['admin'] },
];

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();

  const userRole = user?.role || 'usher';
  const isAdmin = userRole === 'admin';
  
  // Filter menu based on user role
  const menuItems = allMenuItems.filter(item => item.roles.includes(userRole));

  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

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
      </div>

      {/* Sidebar Overlay */}
      {sidebarOpen && (
        <div onClick={() => setSidebarOpen(false)} className="lg:hidden fixed inset-0 bg-black/50 z-40" />
      )}

      {/* Sidebar */}
      <aside className={`fixed top-0 left-0 h-full w-64 bg-[#002B5C] z-50 transform transition-transform lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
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

        <nav className="px-3 mt-2 space-y-1">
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

        <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-white/10">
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
            className="flex items-center gap-3 w-full px-4 py-2.5 text-sm font-medium text-white/70 hover:bg-[#E31937] hover:text-white rounded-lg transition-all duration-200"
          >
            <LogOutIcon className="w-5 h-5" />
            <span>Keluar</span>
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
