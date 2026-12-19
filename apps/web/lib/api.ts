'use client';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public field?: string) { super(message); }
}

let onLoggedOut: (() => void) | null = null;
export const setLoggedOutHandler = (fn: () => void) => { onLoggedOut = fn; };

// The login lives in httpOnly cookies that scripts cannot read. This flag cookie only says "someone is signed in".
export const hasSession = () => typeof document !== 'undefined' && /(?:^|;\s*)di_s=1/.test(document.cookie);
export const saveTokens = (_a?: string, _r?: string) => undefined;
export const clearTokens = () => { if (typeof document !== 'undefined') document.cookie = 'di_s=; Max-Age=0; Path=/'; };
const SITE = { 'X-Client': 'web', 'X-Requested-With': 'datainvest' };

async function raw(method: string, path: string, body?: unknown, extra: Record<string, string> = {}, form?: FormData) {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...SITE, ...extra },
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Please check your internet connection and try again.');
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const m = data?.message;
    throw new ApiError(res.status, data?.code ?? 'ERROR', Array.isArray(m) ? m.join('. ') : (m ?? 'Something went wrong. Please try again.'), data?.field);
  }
  return data;
}

let refreshing: Promise<boolean> | null = null;
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try { await raw('POST', '/auth/refresh', {}); return true; } catch { return false; } finally { setTimeout(() => { refreshing = null; }, 0); }
  })();
  return refreshing;
}

export async function api<T = any>(method: string, path: string, body?: unknown, opts: { idem?: boolean; form?: FormData } = {}): Promise<T> {
  const extra: Record<string, string> = opts.idem ? { 'Idempotency-Key': `${Date.now()}-${Math.random().toString(36).slice(2)}` } : {};
  try {
    return await raw(method, path, body, extra, opts.form);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && hasSession() && !/^\/auth\/(login|refresh)/.test(path)) {
      if (await refresh()) return raw(method, path, body, extra, opts.form);
      clearTokens(); onLoggedOut?.();
    }
    throw e;
  }
}
export const get = <T = any>(p: string) => api<T>('GET', p);
export const post = <T = any>(p: string, b?: unknown, idem = false) => api<T>('POST', p, b ?? {}, { idem });
export const upload = <T = any>(p: string, file: File) => { const f = new FormData(); f.append('file', file); return api<T>('POST', p, undefined, { form: f }); };

export const rm = (v: string | number | null | undefined) =>
  `RM ${Number(v ?? 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const niceDate = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'After approval');

/** Downloads a file that needs the login (PDF statement, CSV report). */
export async function download(path: string, fallbackName: string) {
  const go = () => fetch(`/api${path}`, { headers: SITE });
  let res: Response;
  try { res = await go(); if (res.status === 401 && (await refresh())) res = await go(); } catch { throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Please try again.'); }
  if (!res.ok) {
    const d = await res.json().catch(() => null);
    throw new ApiError(res.status, d?.code ?? 'ERROR', d?.message ?? 'Could not create the file.');
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
