'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { clearTokens, get, hasSession, post, saveTokens, setLoggedOutHandler } from './api';

export type Me = {
  id: string; email: string; role: 'SUPER_ADMIN' | 'AGENT' | 'INVESTOR' | 'AUDITOR'; status: string; mustChangePassword: boolean;
  investor: null | { fullName: string; kycStatus: string; country: string };
  agent: null | { fullName: string; status: string; referralCode: string };
};
type Ctx = { ready: boolean; me: Me | null; login: (email: string, password: string, totp?: string) => Promise<Me | 'OTP' | 'TOTP'>; finishLogin: (t: { accessToken: string; refreshToken: string }) => Promise<Me>; logout: () => Promise<void>; reload: () => Promise<void> };
const AuthCtx = createContext<Ctx>(null as never);
export const useAuth = () => useContext(AuthCtx);
export const displayName = (m: Me | null) => m?.investor?.fullName ?? m?.agent?.fullName ?? m?.email ?? '';
export const initialsOf = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('') || '?';
export const homeFor = (r: Me['role']) => (r === 'SUPER_ADMIN' || r === 'AUDITOR' ? '/admin' : r === 'AGENT' ? '/agent' : '/investor');

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);

  const reload = useCallback(async () => {
    try { setMe(await get<Me>('/auth/me')); } catch { setMe(null); }
  }, []);

  useEffect(() => {
    setLoggedOutHandler(() => setMe(null));
    (async () => { if (hasSession()) await reload(); setReady(true); })();
  }, [reload]);

  const finishLogin = useCallback(async (t: { accessToken: string; refreshToken: string }) => {
    saveTokens(t.accessToken, t.refreshToken);
    const m = await get<Me>('/auth/me');
    setMe(m);
    return m;
  }, []);

  const login = useCallback(async (email: string, password: string, totp?: string) => {
    const t = await post('/auth/login', totp ? { email, password, totp } : { email, password });
    if (t.totpRequired) return 'TOTP' as const;
    if (t.otpRequired) return 'OTP' as const;
    return finishLogin(t);
  }, [finishLogin]);

  const logout = useCallback(async () => {
    try { await post('/auth/logout'); } catch { /* already out */ }
    clearTokens(); setMe(null);
  }, []);

  const value = useMemo(() => ({ ready, me, login, finishLogin, logout, reload }), [ready, me, login, finishLogin, logout, reload]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
