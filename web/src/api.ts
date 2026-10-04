export type Row = Record<string, any>;

/** A failed API call; `status` lets callers tell an expired session (401) from other errors. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'ApiError'; }
}

/** FastAPI errors are {"detail": "..."} (or a list of validation errors); return the readable part. */
export function errorMessage(text: string, status: number) {
  try {
    const detail = JSON.parse(text).detail;
    if (Array.isArray(detail)) return detail.map((d: Row) => d.msg).join(', ');
    if (detail != null) return String(detail);
  } catch {}
  return text.trim() || `Request failed (${status})`;
}

export async function api(path: string, init: RequestInit = {}) {
  // FormData (file uploads) needs the browser to set its own multipart boundary.
  const json = !(init.body instanceof FormData);
  const response = await fetch(`/api${path}`, { credentials: 'include', ...init, headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...init.headers } });
  if (!response.ok) throw new ApiError(errorMessage(await response.text(), response.status), response.status);
  return response.status === 204 ? null : response.json();
}

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;
