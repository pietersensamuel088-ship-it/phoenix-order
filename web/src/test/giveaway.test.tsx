import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../lib/api';
import { imageProblem, MAX_IMAGE_BYTES } from '../components/giveaway/prize-editor';
import { GiveawayPage } from '../pages/giveaway';
import { renderWithProviders } from './render';

const png = (bytes = 10) => new File([new Uint8Array(bytes)], 'prize.png', { type: 'image/png' });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('imageProblem', () => {
  it('accepts screenshots and refuses other files', () => {
    expect(imageProblem(png())).toBeUndefined();
    expect(imageProblem(new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }))).toMatch(/PNG, JPEG, WebP or GIF/);
    expect(imageProblem(new File(['x'], 'x.pdf', { type: 'application/pdf' }))).toMatch(/PNG/);
    expect(imageProblem(png(MAX_IMAGE_BYTES + 1))).toMatch(/5 MB/);
  });
});

describe('api uploads', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('lets the browser set the multipart content type for FormData', async () => {
    const fetch = vi.fn().mockResolvedValue(json({}));
    vi.stubGlobal('fetch', fetch);
    const form = new FormData();
    form.append('file', png());
    await api('/wheels/abc/image', { method: 'PUT', body: form });
    expect(fetch.mock.calls[0][1].headers).toEqual({});
  });
});

describe('GiveawayPage prize', () => {
  let calls: { method: string; path: string; body: any }[];
  const wheel = { id: 'abc123', title: 'Friday giveaway', names: ['Alice', 'Bob'], winners: [], prize: '$50M', image_url: null, source: 'website' };

  beforeEach(() => {
    calls = [];
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = url.replace(/^\/api/, ''), method = init.method || 'GET';
      calls.push({ method, path, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
      if (path === '/wheels' && method === 'GET') return json([{ ...wheel, names: null, count: 2 }]);
      if (path === '/voice-channels') return json({ channels: [] });
      if (path === `/wheels/${wheel.id}` && method === 'GET') return json(wheel);
      if (path === `/wheels/${wheel.id}` && method === 'PATCH') return json({ ...wheel, prize: JSON.parse(init.body as string).prize });
      if (path === `/wheels/${wheel.id}/image` && method === 'PUT') return json({ ...wheel, image_url: `/api/wheels/${wheel.id}/image?v=1` });
      return json({ detail: 'unexpected' }, 500);
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the saved prize and saves a new one', async () => {
    renderWithProviders(<GiveawayPage wheelId={wheel.id} />);
    const input = await screen.findByDisplayValue('$50M');
    expect(screen.getByRole('button', { name: 'Save prize' })).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, 'AK-47');
    await userEvent.click(screen.getByRole('button', { name: 'Save prize' }));
    await waitFor(() => expect(calls.some(c => c.method === 'PATCH' && c.body.prize === 'AK-47')).toBe(true));
  });

  it('uploads a screenshot pasted with Ctrl+V', async () => {
    renderWithProviders(<GiveawayPage wheelId={wheel.id} />);
    await screen.findByDisplayValue('$50M');
    const paste = new Event('paste', { cancelable: true }) as ClipboardEvent;
    Object.defineProperty(paste, 'clipboardData', { value: { files: [png()] } });
    await act(async () => { window.dispatchEvent(paste); });
    await waitFor(() => expect(calls.some(c => c.method === 'PUT' && c.path === `/wheels/${wheel.id}/image` && c.body instanceof FormData)).toBe(true));
    expect(await screen.findByRole('button', { name: 'Remove screenshot' })).toBeInTheDocument();
  });

  it('keeps the prize of a new wheel until it is saved', async () => {
    renderWithProviders(<GiveawayPage />);
    await userEvent.type(screen.getByRole('textbox', { name: "What's the prize?" }), 'Golden car');
    expect(screen.queryByRole('button', { name: 'Save prize' })).not.toBeInTheDocument();
    expect(screen.getByText(/Saved with the wheel when you share it/)).toBeInTheDocument();
    expect(calls.some(c => c.method === 'PATCH' || c.method === 'POST')).toBe(false);
  });
});
