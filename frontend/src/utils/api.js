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
  (error) => {
    // Only redirect on 401 if on admin pages and not already on login
    if (error.response?.status === 401) {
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
