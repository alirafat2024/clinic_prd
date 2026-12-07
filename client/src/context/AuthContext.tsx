import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { LoginInput, LoginResponse, SessionUser } from '@clinic/shared';
import { apiGet, apiPost, setAccessToken, setUnauthorizedHandler } from '../lib/api';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  user: SessionUser | null;
  status: AuthStatus;
  login: (username: string, password: string, roleName: LoginInput['roleName']) => Promise<SessionUser>;
  logout: () => Promise<void>;
  logoutEverywhere: () => Promise<void>;
  reloadProfile: () => Promise<SessionUser | null>;
  setUser: (user: SessionUser) => void;
  can: (permission: string) => boolean;
  canAny: (permissions: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const queryClient = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    setUnauthorizedHandler(() => {
      setUserState(null);
      setStatus('unauthenticated');
      queryClient.clear();
    });

    (async () => {
      try {
        const profile = await apiGet<SessionUser>('/auth/me');
        if (cancelled) return;
        setUserState(profile);
        setStatus('authenticated');
      } catch {
        if (cancelled) return;
        setUserState(null);
        setStatus('unauthenticated');
      }
    })();

    return () => {
      cancelled = true;
      setUnauthorizedHandler(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(
    async (username: string, password: string, roleName: LoginInput['roleName']) => {
      const result = await apiPost<LoginResponse>('/auth/login', { username, password, roleName });
      setAccessToken(result.accessToken);
      setUserState(result.user);
      setStatus('authenticated');
      return result.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiPost('/auth/logout');
    } catch {
      /* ignore — clear locally regardless */
    } finally {
      setAccessToken(null);
      setUserState(null);
      setStatus('unauthenticated');
      queryClient.clear();
    }
  }, [queryClient]);

  const logoutEverywhere = useCallback(async () => {
    try {
      await apiPost('/auth/logout-all');
    } catch {
      /* ignore */
    } finally {
      setAccessToken(null);
      setUserState(null);
      setStatus('unauthenticated');
      queryClient.clear();
    }
  }, [queryClient]);

  const reloadProfile = useCallback(async () => {
    try {
      const profile = await apiGet<SessionUser>('/auth/me');
      setUserState(profile);
      return profile;
    } catch {
      return null;
    }
  }, []);

  const can = useCallback(
    (permission: string) => Boolean(user?.permissions.includes(permission) || user?.permissions.includes('*')),
    [user],
  );

  const canAny = useCallback(
    (permissions: string[]) => permissions.some((permission) => can(permission)),
    [can],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      logout,
      logoutEverywhere,
      reloadProfile,
      setUser: setUserState,
      can,
      canAny,
    }),
    [user, status, login, logout, logoutEverywhere, reloadProfile, can, canAny],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
