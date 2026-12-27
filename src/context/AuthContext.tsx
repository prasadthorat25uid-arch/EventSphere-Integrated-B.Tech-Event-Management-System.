import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getToken, setToken } from '../api';
import type { MetaData, User } from '../types';

interface AuthContextValue {
  user: User | null;
  meta: MetaData | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  loginWithPasswordOnly: (password: string) => Promise<User>;
  register: (payload: Record<string, any>) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshMeta: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMeta = useCallback(async () => {
    try {
      const data = await api<MetaData>('/api/meta');
      setMeta(data);
    } catch (e) {
      console.error('Failed to load metadata', e);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      return;
    }
    try {
      const data = await api<{ user: User }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    Promise.all([refreshMeta(), refreshUser()]).finally(() => setLoading(false));
  }, [refreshMeta, refreshUser]);

  const login = useCallback(async (identifier: string, password: string) => {
    const data = await api<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const loginWithPasswordOnly = useCallback(async (password: string) => {
    const data = await api<{ token: string; user: User }>('/api/admin/login-password', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(
    async (payload: Record<string, any>) => {
      const data = await api<{ token: string; user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setToken(data.token);
      setUser(data.user);
      await refreshMeta();
      return data.user;
    },
    [refreshMeta]
  );

  const logout = useCallback(() => {
    api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, meta, loading, login, loginWithPasswordOnly, register, logout, refreshUser, refreshMeta }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
