import axios from 'axios';

// Dinamis: gunakan origin yang sama untuk API
// Bisa diakses via localhost, IP, hostname, atau domain
const getBaseURL = () => {
  // Jika ada env variable, gunakan itu (untuk production)
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  
  // Production (Vercel, dll) - gunakan /api relative path
  if (import.meta.env.PROD) {
    return '/api';
  }
  
  // Development: gunakan origin yang sama dengan port backend
  const { protocol, hostname } = window.location;
  
  // Jika sudah di port 3001 (served dari backend), gunakan /api
  if (window.location.port === '3001') {
    return '/api';
  }
  
  // Jika di dev server atau lainnya, arahkan ke backend port 3001
  return `${protocol}//${hostname}:3001/api`;
};

const api = axios.create({
  baseURL: getBaseURL(),
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Response interceptor
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const original = error.config || {};
    const isAuthEndpoint = String(original.url || '').includes('/auth/');
    const code = error.response?.data?.code;

    // Sesi dicabut (idle > 5 menit, login di perangkat lain, atau logout saat
    // redeploy) -> jangan buang waktu refresh (pasti gagal), langsung logout.
    if (status === 401 && code === 'SESSION_REVOKED') {
      try { localStorage.removeItem('pkag-auth'); } catch {}
      delete api.defaults.headers.common['Authorization'];
      const isAdminPage = window.location.pathname.startsWith('/admin');
      const isLoginPage = window.location.pathname === '/admin/login';
      if (isAdminPage && !isLoginPage) {
        window.location.href = '/admin/login';
      }
      return Promise.reject(error);
    }

    // Access token kedaluwarsa -> refresh SEKALI lalu ulangi request asli.
    // (Refresh token tersimpan di 'pkag-auth' sejak login; gagal refresh
    //  -> lanjut ke logout di bawah.)
    if (status === 401 && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      try {
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem('pkag-auth') || 'null'); } catch {}
        const refreshToken = stored?.state?.refreshToken;
        if (refreshToken) {
          const res = await api.post('/auth/refresh', { refreshToken });
          const accessToken = res.data?.data?.accessToken;
          if (accessToken) {
            api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
            if (stored?.state) {
              stored.state.token = accessToken;
              localStorage.setItem('pkag-auth', JSON.stringify(stored));
            }
            original.headers = { ...(original.headers || {}), Authorization: `Bearer ${accessToken}` };
            return api(original);
          }
        }
      } catch (refreshErr) {
        // refresh gagal -> jatuh ke logout di bawah
      }
    }

    // Only redirect on 401 if on admin pages and not already on login
    if (status === 401) {
      const isAdminPage = window.location.pathname.startsWith('/admin');
      const isLoginPage = window.location.pathname === '/admin/login';
      
      if (isAdminPage && !isLoginPage) {
        localStorage.removeItem('pkag-auth');
        window.location.href = '/admin/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
