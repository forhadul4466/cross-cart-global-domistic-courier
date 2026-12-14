import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authApi, setTokens, clearTokens, loadTokens, setLogoutHandler } from '@crosscart/api-client';
import type { AuthUser } from '@crosscart/types';

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  accessToken: string | null;
  refreshToken: string | null;

  login: (phone: string, password: string, totpCode?: string) => Promise<void>;
  loginWithOtp: (identifier: string, otp: string) => Promise<void>;
  logout: () => Promise<void>;
  loadUser: () => Promise<void>;
  setUser: (user: AuthUser) => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => {
      setLogoutHandler(() => {
        set({ user: null, isAuthenticated: false, accessToken: null, refreshToken: null });
      });

      return {
        user: null,
        isAuthenticated: false,
        isLoading: true,
        accessToken: null,
        refreshToken: null,

        login: async (phone: string, password: string, totpCode?: string) => {
          const result = await authApi.login({ phone, password, totpCode });
          setTokens(result.accessToken, result.refreshToken);
          set({
            user: result.user as AuthUser,
            isAuthenticated: true,
            accessToken: result.accessToken,
            refreshToken: result.refreshToken,
            isLoading: false,
          });
        },

        loginWithOtp: async (identifier: string, otp: string) => {
          const result = await authApi.verifyOtp(identifier, otp, 'LOGIN');
          if (!result.accessToken || !result.refreshToken) {
            throw new Error('OTP verification did not return session tokens');
          }
          setTokens(result.accessToken, result.refreshToken);
          set({
            user: (result.user as AuthUser) || null,
            isAuthenticated: true,
            accessToken: result.accessToken,
            refreshToken: result.refreshToken,
            isLoading: false,
          });
        },

        logout: async () => {
          try { await authApi.logout(); } catch { /* ignore */ }
          clearTokens();
          set({ user: null, isAuthenticated: false, accessToken: null, refreshToken: null, isLoading: false });
        },

        loadUser: async () => {
          loadTokens();
          const token = localStorage.getItem('accessToken');
          if (!token) {
            set({ isLoading: false });
            return;
          }
          try {
            const user = await authApi.me();
            set({ user: user as AuthUser, isAuthenticated: true, accessToken: token, isLoading: false });
          } catch {
            clearTokens();
            set({ user: null, isAuthenticated: false, isLoading: false });
          }
        },

        setUser: (user: AuthUser) => set({ user, isAuthenticated: true }),
      };
    },
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);
