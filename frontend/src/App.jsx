import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { ToastContainer } from './components/ui';
import { useAuthStore } from './hooks/useAuth';
import { useAbsensiAuthStore } from './hooks/useAbsensiAuth';

// Public pages
import Landing from './pages/public/Landing';
import Events from './pages/public/Events';
import EventDetail from './pages/public/EventDetail';
import Register from './pages/public/Register';
import Ticket from './pages/public/Ticket';
import Gallery from './pages/public/Gallery';
import About from './pages/public/About';
import Help from './pages/public/Help';
import FormPage from './pages/public/FormPage';

// Admin pages
import AdminLogin from './pages/admin/Login';
import AdminLayout from './pages/admin/Layout';
import Dashboard from './pages/admin/Dashboard';
import AdminEvents from './pages/admin/Events';
import AdminEmailPrefixes from './pages/admin/EmailPrefixes';
import AdminConsumption from './pages/admin/Consumption';
import AdminGallery from './pages/admin/Gallery';
import AdminUsers from './pages/admin/Users';
import AdminSettings from './pages/admin/Settings';
import AdminRegistrations from './pages/admin/Registrations';
import SiteAppearance from './pages/admin/SiteAppearance';
import AdminForms from './pages/admin/Forms';
import FormResponses from './pages/admin/FormResponses';

// Officer pages
import Scanner from './pages/officer/Scanner';

// Absensi pages (modul terpisah — auth & layout sendiri)
// Hanya fitur operasional: Dashboard, Scan, Absensi Saya, Anggota,
// Form Absensi (+isi form), Konsumsi (+barcode), Laporan Absensi,
// Laporan Konsumsi, Pengguna (UAM). Barcode Absensi & Kehadiran
// (basis absensi_points) tidak dipakai — dirute ulang ke Laporan Absensi.
import AbsensiLogin from './pages/absensi/Login';
import AbsensiLayout from './pages/absensi/Layout';
import AbsensiDashboard from './pages/absensi/Dashboard';
import AbsensiScan from './pages/absensi/Scan';
import AbsensiMyAttendance from './pages/absensi/MyAttendance';
import AbsensiMembers from './pages/absensi/Members';
import AbsensiReports from './pages/absensi/Reports';
import AbsensiConsumptionReport from './pages/absensi/ConsumptionReport';
import AbsensiUsers from './pages/absensi/Users';
import AbsensiAttendanceForms from './pages/absensi/AttendanceForms';
import AbsensiConsumption from './pages/absensi/Consumption';
import AbsensiFormFill from './pages/absensi/FormFill';
import { useIdleMs } from './utils/sessionConfig';

// Guard modul absensi — terpisah dari auth aplikasi event
function AbsensiProtected({ children, roles = ['admin', 'koordinator', 'anggota'] }) {
  const { isAuthenticated, user, checkAuth } = useAbsensiAuthStore();

  useEffect(() => { checkAuth(); }, []);

  if (!isAuthenticated) return <Navigate to="/absensi/login" replace />;
  if (!roles.includes(user?.role || 'anggota')) return <Navigate to="/absensi/scan" replace />;

  return children;
}

// Guard halaman admin/koordinator absensi (layout dengan sidebar)
function AbsensiStaff({ children }) {
  return (
    <AbsensiProtected roles={['admin', 'koordinator']}>
      <AbsensiLayout>{children}</AbsensiLayout>
    </AbsensiProtected>
  );
}

// Penjaga global modul absensi (di dalam Router):
// - Auto-logout tanpa aktivitas (durasi dari server, default 5 menit).
// - Logout otomatis saat deploy baru (hash bundle di index.html berubah).
// Menjaga SEMUA halaman /absensi/* termasuk yang tanpa sidebar
// (Scan, Absensi Saya, isi Form). Area staff juga dijaga Layout.
function AbsensiIdleGuard() {
  const navigate = useNavigate();
  const idleMs = useIdleMs('absensi');
  const idleTimer = useRef(null);
  useEffect(() => {
    const { logout } = useAbsensiAuthStore.getState();
    const doIdleLogout = async () => {
      if (!window.location.pathname.startsWith('/absensi')) return;
      if (window.location.pathname === '/absensi/login') return;
      try { await logout(); } catch { /* abaikan */ }
      navigate('/absensi/login', { replace: true });
    };
    const reset = () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(doIdleLogout, idleMs);
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [navigate, idleMs]);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      try {
        if (!window.location.pathname.startsWith('/absensi')) return;
        const res = await fetch('/', { cache: 'no-store' });
        if (stop) return;
        const text = await res.text();
        const m = text.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
        const cur = m ? m[0] : text.slice(0, 200);
        const prev = window.__pkagHtmlHash;
        if (!prev) { window.__pkagHtmlHash = cur; return; }
        if (prev !== cur) {
          try { await useAbsensiAuthStore.getState().logout(); } catch { /* abaikan */ }
          if (window.location.pathname !== '/absensi/login') navigate('/absensi/login', { replace: true });
        }
      } catch { /* offline -> abaikan */ }
    };
    const t = setInterval(check, 60 * 1000);
    return () => { stop = true; clearInterval(t); };
  }, [navigate]);
  return null;
}


// Protected Route
function ProtectedRoute({ children, requireAdmin = false, blockUsher = false }) {
  const { isAuthenticated, user, checkAuth } = useAuthStore();

  useEffect(() => { checkAuth(); }, []);

  if (!isAuthenticated) return <Navigate to="/admin/login" replace />;
  // Usher hanya boleh memakai scanner; halaman panel admin diarahkan ke sana.
  if (blockUsher && user?.role === 'usher') return <Navigate to="/officer/scanner" replace />;
  if (requireAdmin && user?.role !== 'admin') return <Navigate to="/admin" replace />;
  
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AbsensiIdleGuard />
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<Landing />} />
        <Route path="/events" element={<Events />} />
        <Route path="/events/:slug" element={<EventDetail />} />
        <Route path="/events/:slug/register" element={<Register />} />
        <Route path="/ticket/:code" element={<Ticket />} />
        <Route path="/gallery" element={<Gallery />} />
        <Route path="/about" element={<About />} />
        <Route path="/help" element={<Help />} />
        <Route path="/form/:slug" element={<FormPage />} />
        
        {/* Admin Routes */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<ProtectedRoute blockUsher><AdminLayout /></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="events" element={<AdminEvents />} />
          <Route path="email-prefixes" element={<ProtectedRoute requireAdmin><AdminEmailPrefixes /></ProtectedRoute>} />
          <Route path="consumption" element={<ProtectedRoute requireAdmin><AdminConsumption /></ProtectedRoute>} />
          <Route path="registrations" element={<AdminRegistrations />} />
          <Route path="gallery" element={<AdminGallery />} />
          <Route path="users" element={<ProtectedRoute requireAdmin><AdminUsers /></ProtectedRoute>} />
          <Route path="settings" element={<ProtectedRoute requireAdmin><AdminSettings /></ProtectedRoute>} />
          <Route path="site" element={<ProtectedRoute requireAdmin><SiteAppearance /></ProtectedRoute>} />
          {/* Halaman Tema lama digantikan Tampilan Website */}
          <Route path="theme" element={<Navigate to="/admin/site" replace />} />
          <Route path="forms" element={<ProtectedRoute requireAdmin><AdminForms /></ProtectedRoute>} />
          <Route path="forms/:id/responses" element={<ProtectedRoute requireAdmin><FormResponses /></ProtectedRoute>} />
        </Route>
        
        {/* Officer Routes */}
        <Route path="/officer/scanner" element={<ProtectedRoute><Scanner /></ProtectedRoute>} />

        {/* ===== Modul ABSENSI (terpisah — auth sendiri) ===== */}
        <Route path="/absensi/login" element={<AbsensiLogin />} />
        <Route path="/absensi/scan" element={<AbsensiProtected><AbsensiScan /></AbsensiProtected>} />
        <Route path="/absensi/saya" element={<AbsensiProtected><AbsensiMyAttendance /></AbsensiProtected>} />

        <Route path="/absensi" element={<AbsensiStaff><AbsensiDashboard /></AbsensiStaff>} />
        <Route path="/absensi/members" element={<AbsensiStaff><AbsensiMembers /></AbsensiStaff>} />
        <Route path="/absensi/attendance-forms" element={<AbsensiStaff><AbsensiAttendanceForms /></AbsensiStaff>} />
        <Route path="/absensi/consumption" element={<AbsensiStaff><AbsensiConsumption /></AbsensiStaff>} />
        <Route path="/absensi/reports" element={<AbsensiStaff><AbsensiReports /></AbsensiStaff>} />
        <Route path="/absensi/reports-consumption" element={<AbsensiStaff><AbsensiConsumptionReport /></AbsensiStaff>} />
        <Route path="/absensi/users" element={<AbsensiProtected roles={['admin']}><AbsensiLayout><AbsensiUsers /></AbsensiLayout></AbsensiProtected>} />

        {/* Rute lama yang sudah tidak dipakai — arahkan ke penggantinya agar
            bookmark/link lama tidak 404: Barcode Absensi & Kehadiran (basis
            titik scan) diganti alur Form Absensi + Laporan Absensi. */}
        <Route path="/absensi/points" element={<Navigate to="/absensi/reports" replace />} />
        <Route path="/absensi/attendance" element={<Navigate to="/absensi/reports" replace />} />

        {/* Anggota mengisi form absensi (link yang dibagikan admin) */}
        <Route path="/absensi/form/:id" element={<AbsensiProtected><AbsensiFormFill /></AbsensiProtected>} />
        
        {/* 404 */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      
      <ToastContainer />
    </BrowserRouter>
  );
}
