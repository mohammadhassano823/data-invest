import * as SecureStore from 'expo-secure-store';

export const API = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:4000/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public field?: string) { super(message); }
}

const ACCESS = 'di_access';
const REFRESH = 'di_refresh';
let access: string | null = null;
let onLoggedOut: (() => void) | null = null;
export const setLoggedOutHandler = (fn: () => void) => { onLoggedOut = fn; };

export async function loadTokens() { access = await SecureStore.getItemAsync(ACCESS); return !!(await SecureStore.getItemAsync(REFRESH)); }
export async function saveTokens(a: string, r: string) { access = a; await SecureStore.setItemAsync(ACCESS, a); await SecureStore.setItemAsync(REFRESH, r); }
export async function clearTokens() { access = null; await SecureStore.deleteItemAsync(ACCESS); await SecureStore.deleteItemAsync(REFRESH); }

async function raw(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  let res: Response;
  // A store build must talk to the real server over https. A leftover developer address must never ship.
  if (!__DEV__ && !API.startsWith('https://')) throw new ApiError(0, 'CONFIG', 'This app build is not set up with the server address. Please install the latest version.');
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(access ? { Authorization: `Bearer ${access}` } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your internet connection and try again.');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const m = data?.message;
    throw new ApiError(res.status, data?.code ?? 'ERROR', Array.isArray(m) ? m.join('. ') : (m ?? 'Something went wrong. Please try again.'), data?.field);
  }
  return data;
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const token = await SecureStore.getItemAsync(REFRESH);
      if (!token) return false;
      const t = await raw('POST', '/auth/refresh', { refreshToken: token });
      await saveTokens(t.accessToken, t.refreshToken);
      return true;
    } catch { return false; } finally { setTimeout(() => { refreshing = null; }, 0); }
  })();
  return refreshing;
}

export async function api(method: string, path: string, body?: unknown, idem = false) {
  const extra: Record<string, string> = idem ? { 'Idempotency-Key': `${Date.now()}-${Math.random().toString(36).slice(2)}` } : {};
  try {
    return await raw(method, path, body, extra);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && access && (await refresh())) return raw(method, path, body, extra);
    if (e instanceof ApiError && e.status === 401 && access) { await clearTokens(); onLoggedOut?.(); }
    throw e;
  }
}
export type Picked = { uri: string; name: string; mime: string };
export async function upload(path: string, file: Picked): Promise<{ key: string }> {
  const form = new FormData();
  form.append('file', { uri: file.uri, name: file.name, type: file.mime } as unknown as Blob);
  const send = () => fetch(`${API}${path}`, { method: 'POST', headers: access ? { Authorization: `Bearer ${access}` } : {}, body: form });
  let res: Response;
  try { res = await send(); if (res.status === 401 && (await refresh())) res = await send(); } catch { throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your internet connection and try again.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.code ?? 'ERROR', data?.message ?? 'Could not upload the file.');
  return data;
}
export const get = (p: string) => api('GET', p);
export const post = (p: string, b?: unknown, idem = false) => api('POST', p, b ?? {}, idem);

export const rm = (v: string | number | null | undefined) => `RM ${Number(v ?? 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
