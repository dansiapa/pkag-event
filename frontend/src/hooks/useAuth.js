import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import api from '../utils/api';

export const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      
      login: async (username, password) => {
        try {
          const response = await api.post('/auth/login', { username, password });
          if (response.data.success) {
            // Admin: password benar → lanjut langkah MFA (belum ada token)
            if (response.data.data?.mfa_required) {
              return { success: false, mfa: response.data.data };
            }
            get()._applyLogin(response.data.data);
            return { success: true };
          }
          return { success: false, message: response.data.message };
        } catch (error) {
          return {
            success: false,
            message: error.response?.data?.message || 'Login failed'
          };
        }
      },

      // Langkah ke-2 login admin: kode authenticator ('totp') atau email ('email')
      verifyMfa: async (mfaToken, code, method = 'totp') => {
        try {
          const response = await api.post('/auth/mfa/verify', { mfa_token: mfaToken, code, method });
          if (response.data.success) {
            get()._applyLogin(response.data.data);
            return { success: true };
          }
          return { success: false, message: response.data.message };
        } catch (error) {
          const d = error.response?.data;
          return { success: false, message: d?.message || 'Verifikasi gagal', expired: d?.code === 'MFA_EXPIRED' };
        }
      },

      sendMfaEmail: async (mfaToken) => {
        try {
          const response = await api.post('/auth/mfa/email', { mfa_token: mfaToken });
          return { success: !!response.data.success, message: response.data.message };
        } catch (error) {
          const d = error.response?.data;
          return { success: false, message: d?.message || 'Gagal mengirim kode', expired: d?.code === 'MFA_EXPIRED' };
        }
      },

      _applyLogin: ({ user, accessToken, refreshToken }) => {
        set({ user, token: accessToken, refreshToken, isAuthenticated: true });
        api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
      },
      
      logout: async () => {
        try {
          await api.post('/auth/logout');
        } catch (e) {}
        set({ user: null, token: null, isAuthenticated: false });
        delete api.defaults.headers.common['Authorization'];
      },
      
      checkAuth: () => {
        const token = get().token;
        if (token) {
          api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
          return true;
        }
        return false;
      }
    }),
    {
      name: 'pkag-auth',
      partialize: (state) => ({ user: state.user, token: state.token, refreshToken: state.refreshToken, isAuthenticated: state.isAuthenticated })
    }
  )
);

// Pasang header SEJAK modul dimuat (zustand persist sudah hydrate sinkron).
// Tanpa ini, request pertama setelah refresh halaman admin terkirim tanpa
// Authorization (efek child jalan sebelum checkAuth di parent) -> 401 -> logout.
const initialToken = useAuthStore.getState().token;
if (initialToken) {
  api.defaults.headers.common['Authorization'] = `Bearer ${initialToken}`;
}
