import { useState } from 'react';

// localStorage can throw (private mode, blocked storage, quota): every access here is safe.
export const readStorage = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
export const writeStorage = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };
export const writeJson = (key: string, value: unknown) => { try { writeStorage(key, JSON.stringify(value)); } catch { /* unserialisable */ } };

/** State saved under `key`; `read` and `write` convert between the stored string and the value. */
export function useStoredState<T>(key: string, read: (raw: string | null) => T, write: (value: T) => string) {
  const [value, setValue] = useState(() => read(readStorage(key)));
  return [value, (next: T) => { setValue(next); writeStorage(key, write(next)); }] as const;
}
