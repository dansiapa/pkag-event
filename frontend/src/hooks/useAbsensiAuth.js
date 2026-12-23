import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import absensiApi, { ABSENSI_STORAGE_KEY } from '../utils/absensiApi';

/**
 * Store autentikasi modul ABSENSI — TERPISAH dari useAuthStore() aplikasi event.
 *
 * Konsekuensi yang diinginkan:
 *  - Login admin/officer aplikasi event TIDAK memberi akses ke /absensi/*.
 *  - Login akun absensi TIDAK memberi akses ke /admin/*.
 *  - localStorage key berbeda: 'pkag-absensi-auth' vs 'pkag-auth'.
 */
export const useAbsensiAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,

      login: async (username, password) => {
        try {
          const response = await absensiApi.post('/auth/login', { username, password });
          if (response.data.success) {
            // Admin: password benar → lanjut langkah MFA (belum ada token)
            if (response.data.data?.mfa_required) {
              return { success: false, mfa: response.data.data };
            }
            get()._applyLogin(response.data.data);
            return { success: true, user: response.data.data.user };
          }
          return { success: false, message: response.data.message };
        } catch (error) {
          return {
            success: false,
            message: error.response?.data?.message || 'Login gagal. Periksa koneksi Anda.',
            status: error.response?.status,
          };
        }
      },

      // Langkah ke-2 login admin: kode authenticator ('totp') atau email ('email')
      verifyMfa: async (mfaToken, code, method = 'totp') => {
        try {
          const response = await absensiApi.post('/auth/mfa/verify', { mfa_token: mfaToken, code, method });
          if (response.data.success) {
            get()._applyLogin(response.data.data);
            return { success: true, user: response.data.data.user };
          }
          return { success: false, message: response.data.message };
        } catch (error) {
          const d = error.response?.data;
          return { success: false, message: d?.message || 'Verifikasi gagal', expired: d?.code === 'MFA_EXPIRED' };
        }
      },

      sendMfaEmail: async (mfaToken) => {
        try {
          const response = await absensiApi.post('/auth/mfa/email', { mfa_token: mfaToken });
          return { success: !!response.data.success, message: response.data.message };
        } catch (error) {
          const d = error.response?.data;
          return { success: false, message: d?.message || 'Gagal mengirim kode', expired: d?.code === 'MFA_EXPIRED' };
        }
      },

      _applyLogin: ({ user, accessToken, refreshToken }) => {
        set({ user, token: accessToken, refreshToken, isAuthenticated: true });
        absensiApi.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
      },

      logout: async () => {
        try {
          await absensiApi.post('/auth/logout');
        } catch { /* abaikan */ }
        set({ user: null, token: null, refreshToken: null, isAuthenticated: false });
        delete absensiApi.defaults.headers.common['Authorization'];
      },

      checkAuth: () => {
        const token = get().token;
        if (token) {
          absensiApi.defaults.headers.common['Authorization'] = `Bearer ${token}`;
          return true;
        }
        return false;
      },

      /** Sinkronkan data pengguna terbaru dari server. */
      refreshMe: async () => {
        try {
          const res = await absensiApi.get('/auth/me');
          if (res.data?.success) {
            set({ user: res.data.data, isAuthenticated: true });
            return res.data.data;
          }
        } catch { /* biarkan data lama */ }
        return null;
      },

      /** Peran & helper akses UI. */
      isAdmin: () => get().user?.role === 'admin',
      isAnggota: () => get().user?.role === 'anggota',
      canAccessAdminArea: () => get().user?.role === 'admin',
    }),
    {
      name: ABSENSI_STORAGE_KEY,
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

// Pasang header sejak modul dimuat agar request pertama tidak 401
const initialToken = useAbsensiAuthStore.getState().token;
if (initialToken) {
  absensiApi.defaults.headers.common['Authorization'] = `Bearer ${initialToken}`;
}
