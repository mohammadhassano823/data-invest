import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { registerPush } from './push';
import { clearTokens, get, loadTokens, post, saveTokens, setLoggedOutHandler } from './api';

type Me = { email?: string; role?: string; investor?: { fullName?: string; kycStatus?: string } | null } | null;
export type LoginStep = 'DONE' | 'OTP' | 'TOTP';
type Ctx = { ready: boolean; signedIn: boolean; me: Me; login: (email: string, password: string, totp?: string) => Promise<LoginStep>; verifyOtp: (email: string, code: string) => Promise<void>; logout: () => Promise<void>; reload: () => Promise<void> };
const AuthCtx = createContext<Ctx>(null as never);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [me, setMe] = useState<Me>(null);

  const reload = useCallback(async () => {
    try { setMe(await get('/auth/me')); setSignedIn(true); void registerPush(); } catch { setMe(null); setSignedIn(false); }
  }, []);

  useEffect(() => {
    setLoggedOutHandler(() => { setSignedIn(false); setMe(null); });
    (async () => { if (await loadTokens()) await reload(); setReady(true); })();
  }, [reload]);

  const login = useCallback(async (email: string, password: string, totp?: string): Promise<LoginStep> => {
    const t = await post('/auth/login', totp ? { email, password, totp } : { email, password });
    if (t.totpRequired) return 'TOTP';
    if (t.otpRequired) return 'OTP';
    await saveTokens(t.accessToken, t.refreshToken);
    await reload();
    return 'DONE';
  }, [reload]);

  const verifyOtp = useCallback(async (email: string, code: string) => {
    const t = await post('/auth/login/verify-otp', { email, code });
    await saveTokens(t.accessToken, t.refreshToken);
    await reload();
  }, [reload]);

  const logout = useCallback(async () => {
    try { await post('/auth/logout'); } catch { /* ignore */ }
    await clearTokens(); setSignedIn(false); setMe(null);
  }, []);

  const value = useMemo(() => ({ ready, signedIn, me, login, verifyOtp, logout, reload }), [ready, signedIn, me, login, verifyOtp, logout, reload]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
