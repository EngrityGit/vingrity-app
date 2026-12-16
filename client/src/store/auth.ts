import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User } from '../types';
import { api } from '../lib/api';
import { idbClear } from '../lib/offline';

interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  setSession: (token: string, user: User) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null, token: null, isLoading: false,
      login: async (email, password) => {
        set({ isLoading: true });
        try {
          const { token, user } = await api.login(email, password);
          localStorage.setItem('ndt_token', token);
          set({ token, user, isLoading: false });
        } catch (err) { set({ isLoading: false }); throw err; }
      },
      setSession: (token, user) => { localStorage.setItem('ndt_token', token); set({ token, user }); },
      logout: () => { localStorage.removeItem('ndt_token'); idbClear('cache'); set({ user: null, token: null }); },
      refreshUser: async () => {
        try { set({ user: await api.me() }); } catch { get().logout(); }
      },
    }),
    { name: 'ndt-auth', partialize: s => ({ token: s.token, user: s.user }) }
  )
);
