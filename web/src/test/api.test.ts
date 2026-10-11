import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorMessage, isUnauthorized } from '../lib/api';

const respond = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe('errorMessage', () => {
  it('reads FastAPI detail strings without mangling quotes', () => {
    expect(errorMessage(JSON.stringify({ detail: 'Rank "Captain" is inactive' }), 400)).toBe('Rank "Captain" is inactive');
  });
  it('joins validation error messages', () => {
    expect(errorMessage(JSON.stringify({ detail: [{ msg: 'field required' }, { msg: 'too short' }] }), 422)).toBe('field required, too short');
  });
  it('falls back to the raw text, then to the status', () => {
    expect(errorMessage('Bad gateway', 502)).toBe('Bad gateway');
    expect(errorMessage('', 500)).toBe('Request failed (500)');
  });
});

describe('api', () => {
  it('prefixes /api, sends cookies and parses JSON', async () => {
    const fetch = respond(200, { ok: true });
    vi.stubGlobal('fetch', fetch);
    await expect(api('/me')).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith('/api/me', expect.objectContaining({ credentials: 'include' }));
  });
  it('keeps the JSON content type when callers pass their own headers', async () => {
    const fetch = respond(200, {});
    vi.stubGlobal('fetch', fetch);
    await api('/x', { method: 'POST', headers: { 'X-Test': '1' } });
    expect(fetch.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json', 'X-Test': '1' });
  });
  it('returns null for 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(api('/x', { method: 'DELETE' })).resolves.toBeNull();
  });
  it('throws ApiError carrying the status', async () => {
    vi.stubGlobal('fetch', respond(401, { detail: 'Login required' }));
    const error = await api('/me').catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe('Login required');
    expect(isUnauthorized(error)).toBe(true);
    expect(isUnauthorized(new Error('x'))).toBe(false);
  });
});
