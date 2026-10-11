import { useCallback, useEffect, useRef, useState } from 'react';
import { api, Row } from '../lib/api';

/** Fetches `path` once on mount; exposes loading / error so pages never show "empty" while loading or failing. */
export function useApi<T>(path: string, initial: T, coerce?: (value: unknown) => T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const alive = useRef(true);
  const coerceRef = useRef(coerce);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    try {
      const value = await api(path);
      if (!alive.current) return;
      setData(coerceRef.current ? coerceRef.current(value) : value);
      setError('');
    } catch (e) {
      if (alive.current) setError((e as Error).message || 'Request failed');
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => { load(); }, [load]);

  return { data, setData, loading, error, reload: load };
}

export const asList = (value: unknown): Row[] => Array.isArray(value) ? value : [];

/** Convenience wrapper for endpoints that return an array. */
export const useList = (path: string) => useApi<Row[]>(path, [], asList);
