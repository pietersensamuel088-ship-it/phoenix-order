import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import { renderWithProviders } from './render';
import { ApiError } from '../lib/api';
import { TrayStatus } from '../components/alerts/tray-status';

const api = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', async importOriginal => ({ ...(await importOriginal<object>()), api }));

const NOW = new Date('2026-01-01T12:00:00Z');
const base = { has_token: true, connected: true, last_seen_at: NOW.toISOString(), state: 'connected', gmod_running: false, app_version: '1', last_test_at: null };
const setHidden = (h: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.dispatchEvent(new Event('visibilitychange'));
};
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const mount = async (data: object) => { api.mockResolvedValue(data); renderWithProviders(<TrayStatus />); await tick(0); };

describe('TrayStatus', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] }); vi.setSystemTime(NOW); api.mockReset(); setHidden(false); });
  afterEach(() => { vi.useRealTimers(); setHidden(false); });

  it('renders connected status', async () => {
    await mount(base);
    expect(screen.getByTestId('tray-badge')).toHaveTextContent('Tray connected');
    expect(screen.queryByText('GMod running')).toBeNull();
  });
  it('renders offline with last seen', async () => {
    await mount({ ...base, connected: false, last_seen_at: new Date(NOW.getTime() - 5 * 60000).toISOString() });
    expect(screen.getByTestId('tray-badge')).toHaveTextContent('Tray offline — last seen 5 min ago');
  });
  it('renders never connected', async () => {
    await mount({ ...base, connected: false, last_seen_at: null, state: null });
    expect(screen.getByTestId('tray-badge')).toHaveTextContent('Never connected');
  });
  it('renders GMod running sub-badge', async () => {
    await mount({ ...base, gmod_running: true });
    expect(screen.getByText('GMod running')).toBeInTheDocument();
  });
  it('renders error state', async () => {
    await mount({ ...base, state: 'error' });
    expect(screen.getByTestId('tray-badge')).toHaveTextContent('Error');
  });
  it('renders nothing without a token', async () => {
    await mount({ ...base, has_token: false });
    expect(screen.queryByTestId('tray-badge')).toBeNull();
  });
  it('polls every 10s', async () => {
    await mount(base);
    expect(api).toHaveBeenCalledTimes(1);
    await tick(10000);
    expect(api).toHaveBeenCalledTimes(2);
    await tick(10000);
    expect(api).toHaveBeenCalledTimes(3);
  });
  it('pauses when hidden and resumes when visible', async () => {
    await mount(base);
    act(() => setHidden(true));
    await tick(30000);
    expect(api).toHaveBeenCalledTimes(1);
    act(() => setHidden(false));
    await tick(0);
    expect(api).toHaveBeenCalledTimes(2);
    await tick(10000);
    expect(api).toHaveBeenCalledTimes(3);
  });
  it('survives 401 and 5xx and keeps polling', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await mount(base);
    api.mockRejectedValueOnce(new ApiError('nope', 401)).mockRejectedValueOnce(new ApiError('boom', 500));
    await tick(10000);
    await tick(10000);
    expect(screen.getByTestId('tray-badge')).toHaveTextContent('Tray connected');
    await tick(10000);
    expect(api).toHaveBeenCalledTimes(4);
    warn.mockRestore();
  });
  it('flashes when last_test_at changes and clears after 5s', async () => {
    await mount(base);
    expect(screen.queryByRole('status')).toBeNull();
    api.mockResolvedValue({ ...base, last_test_at: NOW.toISOString() });
    await tick(10000);
    expect(screen.getByRole('status')).toHaveTextContent('Test received');
    await tick(5000);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText(/Last test/)).toBeInTheDocument();
  });
  it('does not flash for a test already present on first load', async () => {
    await mount({ ...base, last_test_at: NOW.toISOString() });
    expect(screen.queryByRole('status')).toBeNull();
  });
});
