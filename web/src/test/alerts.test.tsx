import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from './render';
import { PAYCHECK_SEC, discordReport, emptyRound, estimateTimes, giveCommand, roundNet } from '../components/alerts/engine';
import {
  adjustSits, closeReport, copyGive, flushLines, getAlertsState, loadGangNames, loadRules, primeAudio, queueLines, replayHistory, resetForTests, syncPayoutRound, updateSettings,
} from '../components/alerts/store';
import { ApiError } from '../lib/api';
import { AlertsHeaderActions, AlertsPage } from '../pages/member/alerts';
import { GameAlertsPage } from '../pages/game-alerts';
import golden from './fixtures/payout-report.json';

const api = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', async importOriginal => ({ ...(await importOriginal<object>()), api }));

describe('payout round', () => {
  const round = { ...emptyRound(), withdrawals: [{ ts: 1, amount: 10000, src: 'printer' as const }, { ts: 2, amount: 2555, src: 'bot' as const }] };

  it('takes the tax cut, rounded down', () => {
    expect(roundNet(round, 10)).toBe(12555 - 1255);
    expect(giveCommand(round, 0)).toBe('/give 12555');
  });
  it('report sums per person and matches the shared golden (pinned in backend test_payout_rounds)', () => {
    expect(discordReport(golden.entries as never)).toBe(golden.expected);
  });
  it('builds a Discord report', () => {
    expect(discordReport([])).toBe('');
    const text = discordReport([{ ts: 1, name: 'Bob', amount: 1000, tax: 10 }]);
    expect(text).toContain('1 PLAYER');
    expect(text).toContain('Bob');
    expect(text.startsWith('```ansi')).toBe(true);
  });
});

const flush = () => new Promise(resolve => setTimeout(resolve));
const ev = (kind: string, info: Record<string, unknown> = {}, status = 'saved', text = kind) => ({ kind, text, status, info, at: Math.floor(Date.now() / 1000) });
const scanner = (num: string, status = 'saved') => ev('scanner', { num, who: 'A', job: 'Cop' }, status, `Scanner ${num} tripped by A (Cop)`);
const territory = (name: string, status = 'saved') => ev('territory', { name }, status, `${name} is being captured`);
type Call = { sent_at: number; rules_version: string; lines: { at: number; text: string }[] };
/** Answers /member/log-ingest with the given events (or a function of the request); everything else gets `rest`. */
const serve = (events: unknown[] | ((body: Call) => unknown[]) = [], extra: object = {}, rest: unknown = { id: null }) =>
  api.mockImplementation(async (path: string, init?: { body?: string }) => {
    if (path !== '/member/log-ingest') return rest;
    const body: Call = JSON.parse(init!.body!);
    const list = typeof events === 'function' ? events(body) : events;
    return { saved: list.length, dup: 0, ignored: 0, by_kind: {}, ...extra, events: list };
  });
const ingests = () => api.mock.calls.filter(c => c[0] === '/member/log-ingest').map(c => JSON.parse(c[1].body) as Call);

describe('alerts store', () => {
  beforeEach(() => { localStorage.clear(); resetForTests(); api.mockReset(); serve(); });

  it('sends live lines to log-ingest with sent_at', async () => {
    queueLines(['hello']);
    await flushLines();
    const [body] = ingests();
    expect(body.lines).toEqual([{ at: expect.any(Number), text: 'hello' }]);
    expect(body.sent_at).toBeGreaterThanOrEqual(body.lines[0].at);
  });

  it('drops lines that match no server rule', async () => {
    api.mockImplementation(async (path: string) => path === '/member/console-filter-rules' ? { version: 'v1', contains: ['tripped by', 'PO_SIT'] } : { events: [] });
    await loadRules();
    queueLines(['junk', 'Scanner 1 was tripped by A (Cop).', 'more junk']);
    await flushLines();
    expect(ingests()[0].lines.map(l => l.text)).toEqual(['Scanner 1 was tripped by A (Cop).']);
    expect(ingests()[0].rules_version).toBe('v1');
    api.mockClear();
    queueLines(['only junk']);
    await flushLines();
    expect(api).not.toHaveBeenCalled();
  });

  it('sends everything when the rules cannot be fetched', async () => {
    api.mockRejectedValueOnce(new Error('offline'));
    await loadRules();
    serve();
    queueLines(['anything']);
    await flushLines();
    expect(ingests()[0].lines).toHaveLength(1);
  });

  it('sends a burst in batches of at most 500', async () => {
    queueLines(Array.from({ length: 1200 }, (_, i) => `line ${i}`));
    await vi.waitFor(() => expect(ingests()).toHaveLength(3));
    expect(ingests().map(b => b.lines.length)).toEqual([500, 500, 200]);
  });

  it('flushes after a second', async () => {
    vi.useFakeTimers();
    try {
      queueLines(['a']);
      expect(ingests()).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(ingests()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('logs and plays what the server reports', async () => {
    const oscillators = vi.fn();
    vi.stubGlobal('AudioContext', class {
      state = 'running'; currentTime = 0; destination = {};
      createOscillator() { oscillators(); return { type: '', frequency: { value: 0 }, connect: (n: unknown) => n, start() {}, stop() {} }; }
      createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
    });
    try {
      primeAudio();
      serve([scanner('3')]);
      queueLines(['x']);
      await flushLines();
      expect(getAlertsState().feed[0]).toMatchObject({ module: 'scanner', text: 'Scanner 3 tripped by A (Cop)' });
      expect(oscillators).toHaveBeenCalledTimes(4);
      // History and old lines are not shown or played.
      serve([scanner('4', 'history'), scanner('5', 'old')]);
      queueLines(['x']);
      await flushLines();
      expect(getAlertsState().feed).toHaveLength(1);
      expect(oscillators).toHaveBeenCalledTimes(4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows events the tray stored or the server already had', async () => {
    serve([scanner('1', 'tray'), territory('Beach', 'dup')]);
    queueLines(['x']);
    await flushLines();
    expect(getAlertsState().feed.map(f => f.text)).toEqual(['Beach is being captured', 'Scanner 1 tripped by A (Cop)']);
  });

  it('applies the cooldown per scanner', async () => {
    serve([scanner('1'), scanner('1'), scanner('2')]);
    queueLines(['x']);
    await flushLines();
    expect(getAlertsState().feed.filter(f => f.module === 'scanner')).toHaveLength(2);
    expect(getAlertsState().last.scanner?.text).toBe('Scanner 2 tripped by A (Cop)');
  });

  it('marks alerts from a switched-off module as muted', async () => {
    updateSettings({ enabled: { scanner: true, territory: false, payouts: true } });
    serve([territory('Beach')]);
    queueLines(['x']);
    await flushLines();
    expect(getAlertsState().feed[0]).toMatchObject({ module: 'territory', muted: true });
    expect(getAlertsState().last.territory).toBeUndefined();
  });

  it('counts turf kills for the gang from the server events', async () => {
    api.mockResolvedValueOnce(['our guy']);
    await loadGangNames();
    serve([territory('Car Park'), ev('kill', { killer: 'Our Guy', victim: 'Enemy' }, 'saved', 'Our Guy killed Enemy'),
      ev('kill', { killer: 'Enemy', victim: 'Our Guy' }, 'saved', 'Enemy killed Our Guy'), ev('kill', { killer: 'Enemy', victim: 'Stranger' }, 'saved', 'x')]);
    queueLines(['x']);
    await flushLines();
    expect(getAlertsState().turf).toMatchObject([{ name: 'Car Park', kills: 1, deaths: 1 }]);
    expect(getAlertsState().feed.filter(f => f.module === 'raid')).toHaveLength(3);
  });

  it('reloads the sit count when a sit is saved', async () => {
    serve([ev('sit', {}, 'saved', 'Sit taken')], {}, { sits: 3 });
    queueLines(['PO_SIT_TAKEN']);
    await flushLines();
    await flush();
    expect(api).toHaveBeenCalledWith('/member/game-stats');
    expect(getAlertsState().sits).toBe(3);
  });

  it('syncs the payout round right after a withdrawal', async () => {
    const round = { id: 7, withdrawals: [{ ts: 1, amount: 500, src: 'printer' }], payments: [], copied_amount: null };
    serve([ev('withdrawal', { amount: 500, src: 'printer' }, 'saved', 'Withdrew $500 from printer')], {}, round);
    queueLines(['[Printer] You withdrew $500']);
    await flushLines();
    await flush();
    expect(api).toHaveBeenCalledWith('/member/payout-round');
    expect(getAlertsState().round).toMatchObject({ id: 7, withdrawals: [{ amount: 500 }] });
  });

  it('syncs after a recorded payment and says why a payment was not recorded', async () => {
    serve([ev('payment', { name: 'Bob', amount: 9000 }, 'saved', 'Paid Bob: $9,000'),
      ev('payment', { name: 'Eve', amount: 5, reason: 'copied amount was $9,000' }, 'ignored', 'Paid Eve: $5')]);
    queueLines(['x']);
    await flushLines();
    await flush();
    expect(api).toHaveBeenCalledWith('/member/payout-round');
    const texts = getAlertsState().feed.map(f => f.text);
    expect(texts).toContain('Paid Bob: $9,000');
    expect(texts).toContain('Paid Eve: $5 — not recorded (copied amount was $9,000).');
  });

  it('says the tray is sending, once', async () => {
    serve([], { tray: true });
    queueLines(['a']); await flushLines();
    queueLines(['b']); await flushLines();
    expect(getAlertsState().feed.filter(f => f.text.startsWith('Tray app is sending your log'))).toHaveLength(1);
  });

  it('keeps lines that could not be sent for the next try', async () => {
    api.mockRejectedValueOnce(new Error('down'));
    queueLines(['a']);
    await flushLines();
    expect(getAlertsState().feed[0].text).toContain('Could not send the log lines');
    serve();
    await flushLines();
    expect(ingests().at(-1)!.lines.map(l => l.text)).toEqual(['a']);
  });

  it('copies the /give for the withdrawn amount and lets the server match the payment', async () => {
    updateSettings({ taxRate: 10 });
    const round = { id: 1, withdrawals: [{ ts: 1, amount: 10000, src: 'printer' }], payments: [], copied_amount: null };
    api.mockResolvedValue(round);
    await syncPayoutRound();
    api.mockClear();
    api.mockResolvedValue({ ...round, copied_amount: 9000 });
    expect(await copyGive()).toBe('/give 9000');
    expect(api).toHaveBeenCalledWith('/member/payout-round/set-amount', { method: 'POST', body: JSON.stringify({ amount: 9000, tax_rate: 10, share: true }) });
    await flush();
    expect(getAlertsState().round.copiedAmount).toBe(9000);
  });
});

describe('AlertsPage', () => {
  beforeEach(() => { localStorage.clear(); resetForTests(); api.mockResolvedValue([]); });

  it('warns about unsupported browsers and links the setup guides', async () => {
    renderWithProviders(<AlertsHeaderActions me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Alert settings' }));
    expect(await screen.findByText("This browser can't watch files")).toBeInTheDocument();
    expect(await screen.findByText('Setup guides')).toHaveAttribute('href', '/guide/console-log');
  });
});

describe('GameAlertsPage (staff)', () => {
  beforeEach(() => localStorage.clear());
  it('shows each raid with its outcome and kills', async () => {
    const at = '2026-10-04T20:00:00Z';
    const overview = {
      days: 7, totals: { scanner: 1, territory: 0, payout: 0, kill: 1, raid: 0 }, payout_total: 0,
      outcomes: { lost: 1, defended: 0, fight: 0, no_kills: 0 }, reporters: [], territories: [],
      turf: { fights: 0, won: 0, lost: 0 }, turf_fights: [],
      intruders: [{ name: 'Raider', trips: 1, kills: 1, deaths: 0 }],
      raids: [{
        type: 'raid', won: 0, lost: 1, start: at, end: at, outcome: 'lost', outcome_label: 'We got killed', intruders: ['Raider'], reporters: [],
        trips: [{ num: '2', who: 'Raider', job: 'Thief', at }],
        kills: [{ killer: 'Raider', victim: 'Our Guy', weapon: 'm9k_ak47', side: 'lost', killer_ours: false, victim_ours: true, at }],
      }],
    };
    const counters = { since: at, next_reset: at, people: [{ discord_id: '2', name: 'Officer', reports: 3, kill: 1 }] };
    api.mockImplementation(async (path: string) => path === '/game-alerts/counters' ? counters : overview);
    renderWithProviders(<GameAlertsPage canReset />);
    expect(await screen.findByText('we lost someone')).toBeInTheDocument();
    expect(screen.getAllByText('We got killed')).toHaveLength(2);  // stat label + the raid's badge
    expect(api).toHaveBeenCalledWith('/game-alerts/overview?days=7');
    expect(await screen.findByText('Officer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  });

  it('remembers collapsed cards across mounts', async () => {
    const overview = {
      days: 7, totals: { scanner: 0, territory: 0, payout: 0, kill: 0, raid: 0 }, payout_total: 0,
      outcomes: { lost: 0, defended: 0, fight: 0, no_kills: 0 }, reporters: [], territories: [],
      turf: { fights: 0, won: 0, lost: 0 }, turf_fights: [], intruders: [], raids: [],
    };
    const counters = { since: '2026-10-04T20:00:00Z', next_reset: '2026-10-04T20:00:00Z', people: [] };
    api.mockImplementation(async (path: string) => path === '/game-alerts/counters' ? counters : overview);
    const first = renderWithProviders(<GameAlertsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Collapse all' }));
    expect(JSON.parse(localStorage.getItem('po.gameAlerts.closed')!)).toContain('raids');
    first.unmount();
    renderWithProviders(<GameAlertsPage />);
    expect(await screen.findByRole('button', { name: /Raids/ })).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('history from an old console log', () => {
  const PAY = PAYCHECK_SEC * 1000, END = Date.UTC(2026, 9, 4, 20);
  const paycheck = "[DarkRP] [Paycheck] You've received $200.";
  const cursor = { at: new Date(END).toISOString() } as never;
  const history = (lines: string[], modified = END, resumed = false) => ({ type: 'history', lines, modified, cursor, resumed }) as never;
  const win = '{orange MUTINY Turf} | {red Plinko 1000x} won the turf battle for {yellow Park}';
  const won = (name = 'Park', status = 'history') => ev('turf_won', { name, winner: 'Plinko 1000x' }, status);
  const byKind = (kind: string, saved: number) => ({ [kind]: { saved, dup: 0, old: 0, ignored: 0 } });
  beforeEach(() => { resetForTests(); api.mockReset(); serve(); });

  it('dates old lines by counting paychecks back from the last write', () => {
    const t = estimateTimes(['boot', paycheck, 'a', paycheck, 'b'], END);
    expect(t[4]).toBe(END);
    expect(t[3]).toBe(END - PAY / 2);
    expect(t[1]).toBe(END - 1.5 * PAY);
    expect(t[2]).toBe(END - PAY);  // halfway between the two paychecks
    expect(t[0]).toBe(END - 2.5 * PAY);
    expect(t).toEqual([...t].sort((a, b) => a - b));
  });

  it('never dates a line before where reading stopped last time', () => {
    const start = END - 60_000;
    expect(estimateTimes(['a', paycheck, paycheck, paycheck, 'b'], END, start).every(t => t >= start && t <= END)).toBe(true);
    expect(estimateTimes(['a', 'b', 'c'], END, start)).toEqual([start, start + 30_000, END]);
    expect(estimateTimes([], END)).toEqual([]);
  });

  it('times the lines it sends from every paycheck, even those the filter drops', async () => {
    api.mockImplementation(async (path: string) => path === '/member/console-filter-rules' ? { version: 'v', contains: ['tripped by'] } : { events: [] });
    await loadRules();
    serve();
    const lines = [paycheck, 'Scanner 2 was tripped by R (T).', paycheck];
    await replayHistory(history(lines), {});
    expect(ingests()[0].lines).toEqual([{ at: Math.floor(estimateTimes(lines, END)[1] / 1000), text: lines[1] }]);
  });

  it('never sends a line newer than sent_at - 61, so recent history cannot go live', async () => {
    const lines = ['a', 'b', 'c'];
    await replayHistory(history(lines, Date.now()), {});
    const [body] = ingests();
    expect(body.lines).toHaveLength(3);
    expect(body.lines.every(l => l.at <= body.sent_at - 61)).toBe(true);
  });

  it('sends history in batches of 500, then saves the cursor', async () => {
    await replayHistory(history(Array.from({ length: 1100 }, (_, i) => `l${i}`)), {});
    expect(ingests().map(b => b.lines.length)).toEqual([500, 500, 100]);
    const paths = api.mock.calls.map(c => c[0]);
    expect(paths.at(-1)).toBe('/member/log-cursor');
    expect(api.mock.calls.at(-1)![1]).toEqual({ method: 'PUT', body: JSON.stringify(cursor) });
    expect(paths.filter(p => p === '/member/log-cursor')).toHaveLength(1);
  });

  it('shows older turf alerts in the Territory tab', async () => {
    serve([territory('Car Park', 'history')]);
    await replayHistory(history(['Your gang territory Car Park is being captured!']), {});
    const s = getAlertsState();
    expect(s.turf.map(f => f.name)).toEqual(['Car Park']);
    expect(s.last.territory?.text).toBe('Car Park is being captured');
    expect(s.feed.some(f => f.module === 'territory')).toBe(false);  // no feed entry, no sound for history
  });

  it('drops sits on a whole-file re-read and says so in the feed', async () => {
    await replayHistory(history(['PO_SIT_TAKEN', 'Scanner 2 was tripped by Raider (Thief).']), {}, true);
    expect(ingests()[0].lines.map(l => l.text)).toEqual(['Scanner 2 was tripped by Raider (Thief).']);
    expect(getAlertsState().feed[0].text.startsWith('Re-read whole file')).toBe(true);
  });

  it('builds an import report from by_kind and the turf results', async () => {
    serve([won()], { saved: 1, by_kind: byKind('turf_won', 1) });
    await replayHistory(history([win]), {}, true);
    const s = getAlertsState();
    expect(s.report?.byKind.turf_won).toEqual({ found: 1, saved: 1, dup: 0, old: 0, ignored: 0 });
    expect(s.report?.turf[0]).toMatchObject({ name: 'Park', winner: 'Plinko 1000x' });
    expect(s.reportOpen).toBe(true);
  });

  it('keeps the last report when a later read finds nothing new', async () => {
    serve([won()], { saved: 1, by_kind: byKind('turf_won', 1) });
    await replayHistory(history([win]), {}, true);
    closeReport();
    const before = getAlertsState().report;
    expect(before).not.toBeNull();
    await replayHistory(history([], END, true), { at: new Date(END).toISOString() });
    expect(getAlertsState().report).toBe(before);
    expect(getAlertsState().reportOpen).toBe(false);
  });

  it('caps the report turf list at 200 entries', async () => {
    serve(body => body.lines.map((_, i) => won(`Park ${i}`)), { by_kind: byKind('turf_won', 500) });
    await replayHistory(history(Array.from({ length: 500 }, (_, i) => `${win} ${i}`)), {}, true);
    const turf = getAlertsState().report!.turf;
    expect(turf).toHaveLength(200);
    expect(turf.at(-1)!.name).toBe('Park 499');
  });

  it('does not duplicate a turf fight when the same alert is replayed', async () => {
    serve([territory('Car Park', 'history')]);
    const message = history(['Your gang territory Car Park is being captured!']);
    await replayHistory(message, {}, true);
    await replayHistory(message, {}, true);
    expect(getAlertsState().turf).toHaveLength(1);
  });

  it('waits a minute and retries when the server rate-limits, without an error line', async () => {
    let first = true;
    api.mockImplementation(async (path: string) => {
      if (path === '/member/log-ingest' && first) { first = false; throw new ApiError('Too many requests', 429); }
      return { saved: 1, events: [] };
    });
    vi.useFakeTimers();
    try {
      const done = replayHistory(history(['Scanner 2 was tripped by Raider (Thief).']), {}, true);
      await vi.advanceTimersByTimeAsync(60_000);
      await done;
      const calls = api.mock.calls.filter(c => c[0] === '/member/log-ingest');
      expect(calls).toHaveLength(2);
      expect(calls[1][1].body).toBe(calls[0][1].body);
      expect(getAlertsState().feed.some(f => f.text.startsWith('Could not save'))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('sit counter by hand', () => {
  beforeEach(() => { resetForTests(); api.mockReset(); });
  it('sets the count the server returns', async () => {
    api.mockResolvedValue({ sits: 4 });
    await adjustSits(1);
    expect(api).toHaveBeenCalledWith('/member/sits/adjust', { method: 'POST', body: JSON.stringify({ delta: 1 }) });
    expect(getAlertsState().sits).toBe(4);
  });
});

describe('tray token card', () => {
  const me = { discord_id: '1', game_name: null };
  const writeText = vi.fn().mockResolvedValue(undefined);
  beforeEach(() => {
    localStorage.clear(); resetForTests(); api.mockReset(); writeText.mockClear();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path !== '/member/console-token') return [];
      if (init?.method === 'POST') return { token: 'po_secret' };
      if (init?.method === 'DELETE') return { has_token: false };
      return { has_token: false };
    });
  });
  const open = async () => {
    renderWithProviders(<AlertsHeaderActions me={me} onChanged={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: /tray app/i }));
  };

  it('starts with no token and an ember generate button', async () => {
    await open();
    expect(await screen.findByText('No token')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /generate token/i, hidden: true })).toHaveStyle('--button-bg: var(--mantine-color-orange-filled)');
  });
  it('shows the token once and copies it', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    await open();
    await user.click(await screen.findByRole('button', { name: /generate token/i, hidden: true }));
    expect(await screen.findByText('po_secret')).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith('/member/console-token', { method: 'POST' });
    await user.click(screen.getByText('po_secret').parentElement!.querySelector('button')!);
    expect(write).toHaveBeenCalledWith('po_secret');
  });
  it('revokes and returns to no token', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: /generate token/i, hidden: true }));
    await user.click(await screen.findByRole('button', { name: /revoke/i, hidden: true }));
    expect(api).toHaveBeenCalledWith('/member/console-token', { method: 'DELETE' });
    expect(await screen.findByText('Token revoked')).toBeInTheDocument();
    expect(screen.queryByText('po_secret')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /revoke/i, hidden: true })).not.toBeInTheDocument();
  });
  it('shows errors', async () => {
    const user = userEvent.setup();
    await open();
    api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') throw new ApiError('nope', 401);
      return [];
    });
    await user.click(await screen.findByRole('button', { name: /generate token/i, hidden: true }));
    expect(await screen.findByText(/session expired/i)).toBeInTheDocument();
    api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') throw new Error('Failed to fetch');
      return [];
    });
    await user.click(screen.getByRole('button', { name: /generate token/i, hidden: true }));
    expect(await screen.findByText('Failed to fetch')).toBeInTheDocument();
  });
});

describe('TrayTokenCard download button', () => {
  beforeEach(() => { localStorage.clear(); resetForTests(); api.mockReset(); api.mockResolvedValue([]); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it('probes the endpoint, shows 404/401 inline, downloads on success', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AlertsHeaderActions me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    await user.click(screen.getByRole('button', { name: /^tray app$/i }));
    const btn = () => screen.getByRole('button', { name: /download tray app/i, hidden: true });
    const stub = (status: number) => {
      const f = vi.fn(async () => new Response(null, { status }));
      vi.stubGlobal('fetch', f);
      return f;
    };

    const f404 = stub(404);
    await user.click(await screen.findByRole('button', { name: /download tray app/i, hidden: true }));
    expect(await screen.findByText(/isn't available/i)).toBeInTheDocument();
    expect(f404).toHaveBeenCalledWith('/api/member/download-tray-app', expect.objectContaining({ credentials: 'include' }));

    stub(401);
    await user.click(btn());
    expect(await screen.findByText(/session expired/i)).toBeInTheDocument();

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    stub(206);
    await user.click(btn());
    await vi.waitFor(() => expect(clickSpy).toHaveBeenCalled());
  });
});


describe('payout round sync from the tray', () => {
  beforeEach(() => { resetForTests(); api.mockReset(); });

  it('shows the server round when the tray is active', async () => {
    api.mockResolvedValue({ id: 1, tray_active: true, copied_amount: null, withdrawals: [{ ts: 1, amount: 25000, src: 'printer' }], payments: [] });
    await syncPayoutRound();
    const round = getAlertsState().round;
    expect(round.withdrawals).toEqual([{ ts: 1, amount: 25000, src: 'printer' }]);
    expect(round.tray_active).toBe(true);
  });

  it('shows an empty round when the server has none', async () => {
    api.mockResolvedValue({ id: null, tray_active: false, withdrawals: [], payments: [] });
    await syncPayoutRound();
    expect(getAlertsState().round.withdrawals).toEqual([]);
    expect(getAlertsState().round.tray_active).toBe(false);
  });

  it('keeps the last round when the request fails', async () => {
    api.mockResolvedValueOnce({ id: 1, tray_active: true, withdrawals: [{ ts: 1, amount: 100, src: 'bot' }], payments: [] });
    await syncPayoutRound();
    api.mockRejectedValueOnce(new Error('offline'));
    await syncPayoutRound();
    expect(getAlertsState().round.withdrawals).toHaveLength(1);
  });
});

describe('ignored payment notice', () => {
  beforeEach(() => { resetForTests(); api.mockReset(); });

  it('keeps the reason a payment was not recorded from the server round', async () => {
    api.mockResolvedValue({ id: 1, tray_active: true, copied_amount: 2032541, withdrawals: [{ ts: 1, amount: 41228, src: 'printer' }], payments: [],
      last_ignored_payment: { name: 'Kayn Phoenix', amount: 32983, reason: 'mismatch', expected: 2032541 } });
    await syncPayoutRound();
    expect(getAlertsState().round.ignored).toEqual({ name: 'Kayn Phoenix', amount: 32983, reason: 'mismatch', expected: 2032541 });
  });

  it('clears it when the server has none', async () => {
    api.mockResolvedValueOnce({ id: 1, tray_active: true, withdrawals: [], payments: [], last_ignored_payment: { name: 'A', amount: 1, reason: 'no-copy', expected: null } });
    await syncPayoutRound();
    api.mockResolvedValueOnce({ id: 1, tray_active: true, withdrawals: [], payments: [], last_ignored_payment: null });
    await syncPayoutRound();
    expect(getAlertsState().round.ignored).toBeNull();
  });
});
