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
            const { user, accessToken } = response.data.data;
            set({ user, token: accessToken, isAuthenticated: true });
            api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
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
      partialize: (state) => ({ user: state.user, token: state.token, isAuthenticated: state.isAuthenticated })
    }
  )
);
