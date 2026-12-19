import Constants from 'expo-constants';
import { API } from './api';

const parts = (v: string) => v.split('.').map((n) => parseInt(n, 10) || 0);
export const isOlder = (a: string, b: string) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); } return false; };

/** True when the server says this app is too old to be used. If the server cannot be reached the app carries on. */
export async function mustUpdate() {
  try {
    const r = await fetch(`${API}/public/app-config`); if (!r.ok) return false;
    const { minAppVersion } = await r.json();
    return !!minAppVersion && isOlder(Constants.expoConfig?.version ?? '1.0.0', String(minAppVersion));
  } catch { return false; }
}
