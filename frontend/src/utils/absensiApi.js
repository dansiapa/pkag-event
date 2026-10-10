import axios from 'axios';

/**
 * Instance axios TERPISAH untuk modul absensi.
 *
 * Berbeda dari utils/api.js (aplikasi event):
 *  - baseURL menunjuk ke /api/absensi
 *  - Token disimpan di localStorage key 'pkag-absensi-auth' (terpisah),
 *    sehingga login absensi tidak pernah tercampur dengan login aplikasi event.
 */
const getBaseURL = () => {
  if (import.meta.env.VITE_ABSENSI_API_URL) {
    return import.meta.env.VITE_ABSENSI_API_URL;
  }

  // Production (Vercel): relatif ke origin yang sama
  if (import.meta.env.PROD) {
    return '/api/absensi';
  }

  const { protocol, hostname } = window.location;
  if (window.location.port === '3001') {
    return '/api/absensi';
  }
  return `${protocol}//${hostname}:3001/api/absensi`;
};

const absensiApi = axios.create({
  baseURL: getBaseURL(),
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

// Kunci penyimpanan khusus modul absensi
export const ABSENSI_STORAGE_KEY = 'pkag-absensi-auth';

// Response interceptor: refresh token sekali, lalu logout bila gagal
absensiApi.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const original = error.config || {};
    const isAuthEndpoint = String(original.url || '').includes('/auth/');
    const code = error.response?.data?.code;

    // Sesi dicabut (idle > 5 menit, login di perangkat lain, atau logout saat
    // redeploy) -> jangan buang waktu refresh (pasti gagal), langsung logout.
    if (status === 401 && code === 'SESSION_REVOKED') {
      try { localStorage.removeItem(ABSENSI_STORAGE_KEY); } catch {}
      delete absensiApi.defaults.headers.common['Authorization'];
      if (window.location.pathname.startsWith('/absensi')) {
        const isLoginPage = window.location.pathname === '/absensi/login';
        if (!isLoginPage) window.location.href = '/absensi/login';
      }
      return Promise.reject(error);
    }

    if (status === 401 && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      try {
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem(ABSENSI_STORAGE_KEY) || 'null'); } catch { /* abaikan */ }
        const refreshToken = stored?.state?.refreshToken;
        if (refreshToken) {
          const res = await absensiApi.post('/auth/refresh', { refreshToken });
          const accessToken = res.data?.data?.accessToken;
          if (accessToken) {
            absensiApi.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
            if (stored?.state) {
              stored.state.token = accessToken;
              localStorage.setItem(ABSENSI_STORAGE_KEY, JSON.stringify(stored));
            }
            original.headers = { ...(original.headers || {}), Authorization: `Bearer ${accessToken}` };
            return absensiApi(original);
          }
        }
      } catch {
        // refresh gagal -> lanjut logout di bawah
      }
    }

    // Hanya redirect bila sedang di halaman absensi
    if (status === 401 && window.location.pathname.startsWith('/absensi')) {
      const isLoginPage = window.location.pathname === '/absensi/login';
      if (!isLoginPage) {
        localStorage.removeItem(ABSENSI_STORAGE_KEY);
        window.location.href = '/absensi/login';
      }
    }

    return Promise.reject(error);
  }
);

export default absensiApi;
