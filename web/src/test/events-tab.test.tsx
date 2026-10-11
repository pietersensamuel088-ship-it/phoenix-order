import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from './render';
import { EventsTab } from '../pages/member/alerts';

const api = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', async importOriginal => ({ ...(await importOriginal<object>()), api }));

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const hms = (iso: string) => { const d = new Date(iso); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':'); };
const mount = async (data: object[]) => { api.mockResolvedValue(data); const r = renderWithProviders(<EventsTab />); await tick(0); return r; };

const T = (s: number) => new Date(Date.UTC(2026, 0, 1, 12, 0, s)).toISOString();
const ev = (over: object = {}) => ({
  name: 'Wall FFA', started_at: T(0), locked_at: T(60), ended_at: null,
  joined: [{ player: 'Alice', at: T(10) }, { player: 'Bob', at: T(20) }],
  left: [
    { player: 'Early', at: T(30), after_lock: false, seconds_after_lock: null },
    { player: 'Late', at: T(185), after_lock: true, seconds_after_lock: 125 },
  ],
  joined_count: 2, left_after_lock_count: 1, ...over,
});

describe('EventsTab', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] }); api.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('shows empty state', async () => {
    await mount([]);
    expect(screen.getByText('No events yet.')).toBeInTheDocument();
  });
  it('badges: open, closed, ended', async () => {
    await mount([ev({ locked_at: null }), ev({ started_at: T(1) }), ev({ started_at: T(2), ended_at: T(300) })]);
    expect(screen.getByText('Joining Open')).toBeInTheDocument();
    expect(screen.getByText('Joining Closed')).toBeInTheDocument();
    expect(screen.getByText('Ended')).toBeInTheDocument();
  });
  it('joined collapsed by default, expands on click', async () => {
    await mount([ev()]);
    expect(screen.queryByText('Alice')).toBeNull();
    fireEvent.click(screen.getByText('Joined (2)'));
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });
  it('separates after-lock and while-open leavers, formats times and offset', async () => {
    await mount([ev()]);
    expect(screen.getByText('Left after joining closed (1)')).toBeInTheDocument();
    expect(screen.getByText('Left while joining open (1)')).toBeInTheDocument();
    expect(screen.getByText('Late').closest('tr')).toHaveTextContent(hms(T(185)));
    expect(screen.getByText('Late').closest('tr')).toHaveTextContent('+02:05 after lock');
    expect(screen.getByText('Early').closest('tr')).toHaveTextContent(hms(T(30)));
    expect(screen.getByText('Early').closest('tr')).not.toHaveTextContent('after lock');
    expect(screen.getByText(new RegExp(`Started ${hms(T(0))} · Locked ${hms(T(60))} · Ended —`))).toBeInTheDocument();
  });
  it('polls every 10 s and stops on unmount', async () => {
    const { unmount } = await mount([]);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith('/member/events/recent?limit=5');
    await tick(10000);
    expect(api).toHaveBeenCalledTimes(2);
    unmount();
    await tick(30000);
    expect(api).toHaveBeenCalledTimes(2);
  });
});
