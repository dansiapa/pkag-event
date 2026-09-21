import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useEffect } from 'react';
import { ToastContainer } from './components/ui';
import { useAuthStore } from './hooks/useAuth';

// Public pages
import Landing from './pages/public/Landing';
import Events from './pages/public/Events';
import EventDetail from './pages/public/EventDetail';
import Register from './pages/public/Register';
import Ticket from './pages/public/Ticket';
import Gallery from './pages/public/Gallery';
import FormPage from './pages/public/FormPage';

// Admin pages
import AdminLogin from './pages/admin/Login';
import AdminLayout from './pages/admin/Layout';
import Dashboard from './pages/admin/Dashboard';
import AdminEvents from './pages/admin/Events';
import AdminGallery from './pages/admin/Gallery';
import AdminUsers from './pages/admin/Users';
import AdminSettings from './pages/admin/Settings';
import AdminRegistrations from './pages/admin/Registrations';
import ThemeSettings from './pages/admin/ThemeSettings';
import AdminForms from './pages/admin/Forms';
import FormResponses from './pages/admin/FormResponses';

// Officer pages
import Scanner from './pages/officer/Scanner';

// Protected Route
function ProtectedRoute({ children, requireAdmin = false }) {
  const { isAuthenticated, user, checkAuth } = useAuthStore();
  
  useEffect(() => { checkAuth(); }, []);
  
  if (!isAuthenticated) return <Navigate to="/admin/login" replace />;
  if (requireAdmin && user?.role !== 'admin') return <Navigate to="/admin" replace />;
  
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<Landing />} />
        <Route path="/events" element={<Events />} />
        <Route path="/events/:slug" element={<EventDetail />} />
        <Route path="/events/:slug/register" element={<Register />} />
        <Route path="/ticket/:code" element={<Ticket />} />
        <Route path="/gallery" element={<Gallery />} />
        <Route path="/form/:slug" element={<FormPage />} />
        
        {/* Admin Routes */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<ProtectedRoute><AdminLayout /></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="events" element={<AdminEvents />} />
          <Route path="registrations" element={<AdminRegistrations />} />
          <Route path="gallery" element={<AdminGallery />} />
          <Route path="users" element={<ProtectedRoute requireAdmin><AdminUsers /></ProtectedRoute>} />
          <Route path="settings" element={<ProtectedRoute requireAdmin><AdminSettings /></ProtectedRoute>} />
          <Route path="theme" element={<ProtectedRoute requireAdmin><ThemeSettings /></ProtectedRoute>} />
          <Route path="forms" element={<ProtectedRoute requireAdmin><AdminForms /></ProtectedRoute>} />
          <Route path="forms/:id/responses" element={<ProtectedRoute requireAdmin><FormResponses /></ProtectedRoute>} />
        </Route>
        
        {/* Officer Routes */}
        <Route path="/officer/scanner" element={<ProtectedRoute><Scanner /></ProtectedRoute>} />
        
        {/* 404 */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      
      <ToastContainer />
    </BrowserRouter>
  );
}
