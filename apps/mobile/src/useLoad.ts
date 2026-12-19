import { useCallback, useEffect, useState } from 'react';
import { get } from './api';

export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const load = useCallback(async () => {
    setBusy(true); setError(null);
    try { setData(await get(path)); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, busy, reload: load };
}
