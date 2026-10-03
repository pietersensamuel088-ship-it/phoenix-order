export type Row = Record<string, any>;

export async function api(path: string, init: RequestInit = {}) {
  const response = await fetch(`/api${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...init });
  if (!response.ok) {
    const text = await response.text();
    // FastAPI errors are {"detail": "..."} (or a list of validation errors); show the readable part.
    let message = text;
    try { const detail = JSON.parse(text).detail; message = Array.isArray(detail) ? detail.map((d: Row) => d.msg).join(', ') : String(detail ?? text); } catch {}
    throw new Error(message.replaceAll('"', ''));
  }
  return response.status === 204 ? null : response.json();
}
