import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { cinemaApi, clearAuth, getStoredToken, getStoredUser, persistAuth, persistUser } from '../api/client';
import type { AuthUser } from '../types/cinema';
import { AuthContext } from './AuthContext';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const refreshUser = useCallback(async () => {
    if (!getStoredToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await cinemaApi.me();
      persistUser(me);
      setUser(me);
    } catch {
      clearAuth();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!getStoredToken()) return;
    let cancelled = false;
    cinemaApi
      .me()
      .then((me) => {
        if (cancelled) return;
        persistUser(me);
        setUser(me);
      })
      .catch(() => {
        if (cancelled) return;
        clearAuth();
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (loginInput: string, password: string) => {
    const res = await cinemaApi.login(loginInput, password);
    persistAuth(res);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(
    async (payload: { username: string; email: string; password: string; displayName?: string }) => {
      const res = await cinemaApi.register(payload);
      persistAuth(res);
      setUser(res.user);
      return res.user;
    },
    [],
  );

  const logout = useCallback(() => {
    clearAuth();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
