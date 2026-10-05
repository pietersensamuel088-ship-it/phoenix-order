import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from './render';
import { PAYCHECK_SEC, applyPayment, discordReport, emptyRound, estimateTimes, giveCommand, historyEvents, parseLine, reportBody, roundNet } from '../member/alerts/engine';
import { adjustSits, closeReport, copyGive, getAlertsState, handleLine, loadGangNames, replayHistory, resetForTests, syncPayoutRound, updateSettings } from '../member/alerts/store';
import { ApiError } from '../api';
import { AlertsPage } from '../member/alerts';
import { GameAlertsPage } from '../pages/game-alerts';

const api = vi.hoisted(() => vi.fn());
vi.mock('../api', async importOriginal => ({ ...(await importOriginal<object>()), api }));

describe('parseLine', () => {
  it('reads scanner trips', () => {
    expect(parseLine('Scanner 2 was tripped by John Doe (Thief).')).toEqual({ kind: 'scanner', num: '2', who: 'John Doe', job: 'Thief' });
  });
  it('ignores ghost scanner trips (no name)', () => {
    expect(parseLine('Scanner 1 was tripped.')).toBeNull();
    expect(parseLine('Scanner 2 was tripped by Big Mike (G7 is dead!).')).toEqual({ kind: 'scanner', num: '2', who: 'Big Mike', job: 'G7 is dead!' });
  });
  it('reads territory captures', () => {
    expect(parseLine('Your gang territory Car Park is being captured!')).toEqual({ kind: 'territory', name: 'Car Park' });
    expect(parseLine('{orange MUTINY Turf} | {yellow TURF WAR} started for {green Town Square}! Get to the zone!'))
      .toEqual({ kind: 'turfwar', name: 'Town Square' });
    expect(parseLine('MUTINY Turf | TURF WAR started for Town Square! Get to the zone!'))
      .toEqual({ kind: 'turfwar', name: 'Town Square' });
    expect(parseLine('[DarkRP] Your gang territory Park is being captured!')).toEqual({ kind: 'territory', name: 'Park' });
    expect(parseLine('{orange MUTINY Turf} | {yellow TURF WAR} started for {green Park}! Get to the zone!')).toEqual({ kind: 'turfwar', name: 'Park' });
    expect(parseLine('MUTINY Turf | TURF WAR started for Park!')).toEqual({ kind: 'turfwar', name: 'Park' });
  });
  it('reads printer and bot rack withdrawals', () => {
    expect(parseLine('[Printer] You withdrew $12,500')).toEqual({ kind: 'withdrawal', amount: 12500, src: 'printer' });
    expect(parseLine('[DarkRP] +3,000$')).toEqual({ kind: 'withdrawal', amount: 3000, src: 'bot' });
  });
  it('reads payments and tips', () => {
    expect(parseLine('[DarkRP] You gave Lil Stick $9000')).toEqual({ kind: 'payment', name: 'Lil Stick', amount: 9000, tip: false });
    expect(parseLine('[DarkRP] You have donated $500 to Bob!')).toEqual({ kind: 'payment', name: 'Bob', amount: 500, tip: true });
  });
  it('reads kills, with or without a colour code', () => {
    expect(parseLine('^3Big Mike killed Lil Stick using m9k_ak47')).toEqual({ kind: 'kill', killer: 'Big Mike', victim: 'Lil Stick', weapon: 'm9k_ak47' });
  });
  it('ignores everything else', () => {
    expect(parseLine('Hello world')).toBeNull();
    expect(parseLine('[Printer] You withdrew $0')).toBeNull();
  });
});

describe('payout round', () => {
  const round = { ...emptyRound(), withdrawals: [{ ts: 1, amount: 10000, src: 'printer' as const }, { ts: 2, amount: 2555, src: 'bot' as const }] };

  it('takes the tax cut, rounded down', () => {
    expect(roundNet(round, 10)).toBe(12555 - 1255);
    expect(giveCommand(round, 0)).toBe('/give 12555');
  });
  it('only records a payment matching the copied amount', () => {
    expect(applyPayment(round, 'Bob', 100, 0).result).toBe('no-copy');
    const copied = { ...round, copiedAmount: 12555 };
    expect(applyPayment(copied, 'Bob', 100, 0).result).toBe('mismatch');
    const ok = applyPayment(copied, 'Bob', 12555, 0, 5);
    expect(ok.result).toBe('recorded');
    expect(ok.round).toEqual({ withdrawals: [], copiedAmount: null, payouts: [{ ts: 5, name: 'Bob', amount: 12555, tax: 0 }] });
  });
  it('builds a Discord report', () => {
    expect(discordReport([])).toBe('');
    const text = discordReport([{ ts: 1, name: 'Bob', amount: 1000, tax: 10 }]);
    expect(text).toContain('1 PLAYER');
    expect(text).toContain('Bob');
    expect(text.startsWith('```ansi')).toBe(true);
  });
  it('builds the report sent to the server', () => {
    expect(reportBody({ kind: 'payment', name: 'Bob', amount: 900, tip: true }, 10)).toEqual({ kind: 'payout', name: 'Bob', amount: 900, tax: 10, tip: true });
    expect(reportBody({ kind: 'withdrawal', amount: 5, src: 'bot' })).toBeNull();
  });
});

const flush = () => new Promise(resolve => setTimeout(resolve));

describe('alerts store', () => {
  beforeEach(() => { localStorage.clear(); resetForTests(); api.mockReset(); api.mockResolvedValue({ id: 1, duplicate: false }); });

  it('reports alerts to the server, even when the local sound is off', async () => {
    updateSettings({ enabled: { scanner: false, territory: true, payouts: true } });
    handleLine('Scanner 3 was tripped by A (Cop).');
    expect(api).toHaveBeenCalledWith('/member/game-alerts', { method: 'POST', body: JSON.stringify({ kind: 'scanner', num: '3', who: 'A', job: 'Cop' }) });
  });

  it('says when another member already posted the alert', async () => {
    api.mockResolvedValue({ id: 1, duplicate: true });
    handleLine('Your gang territory Beach is being captured!');
    await flush();
    expect(getAlertsState().feed[0].text).toBe('Territory alert was already posted to Discord — not posted twice.');
  });

  it('only reports kills right after a trip that involve the intruder or a gang member', async () => {
    vi.useFakeTimers();
    try {
      api.mockResolvedValueOnce(['our guy']);
      await loadGangNames();
      api.mockResolvedValue({ id: 1, duplicate: false });
      handleLine('A killed B using weapon_crowbar');
      expect(api).toHaveBeenCalledTimes(1);  // only the name list: no trip yet
      handleLine('Scanner 1 was tripped by A (Thief).');
      api.mockClear();
      handleLine('A killed B using weapon_crowbar');             // by the intruder
      handleLine('Random killed Stranger using weapon_crowbar');  // nothing to do with us: dropped
      handleLine('Someone killed Our Guy using weapon_crowbar');  // a gang member died
      expect(api.mock.calls.map(c => JSON.parse(c[1].body).victim)).toEqual(['B', 'Our Guy']);
      expect(api).toHaveBeenCalledWith('/member/game-kills', { method: 'POST', body: JSON.stringify({ killer: 'A', victim: 'B', weapon: 'weapon_crowbar' }) });
      expect(getAlertsState().feed[0]).toMatchObject({ module: 'raid', text: 'Someone killed Our Guy (weapon_crowbar)' });
      vi.advanceTimersByTime(6 * 60 * 1000);
      api.mockClear();
      handleLine('A killed C using weapon_crowbar');
      expect(api).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts kills involving members during a turf fight', async () => {
    api.mockResolvedValueOnce(['our guy']);
    await loadGangNames();
    api.mockResolvedValue({ id: 1, duplicate: false });
    handleLine('Random killed Stranger using weapon_crowbar');  // no fight yet
    handleLine('Your gang territory Car Park is being captured!');
    handleLine('Our Guy killed Enemy using m9k_ak47');
    handleLine('Enemy killed Our Guy using m9k_ak47');
    handleLine('Enemy killed Stranger using m9k_ak47');  // not about us: still reported
    handleLine('Your gang territory Car Park is being captured!');  // same fight continues
    expect(getAlertsState().turf).toMatchObject([{ name: 'Car Park', kills: 1, deaths: 1 }]);
    expect(api.mock.calls.filter(c => c[0] === '/member/game-kills')).toHaveLength(3);
  });

  it('counts a sit when the staff keybind marker shows up', async () => {
    handleLine('PO_SIT_TAKEN');
    handleLine('Someone said PO_SIT_TAKEN in chat');  // only the bare marker counts
    await flush();
    expect(api.mock.calls).toEqual([['/member/sits', { method: 'POST' }]]);
    expect(getAlertsState().sits).toBe(1);
  });

  it('does not report when sharing is off', () => {
    updateSettings({ share: false });
    handleLine('Your gang territory Beach is being captured!');
    expect(api).not.toHaveBeenCalled();
  });

  it('logs alerts and applies the cooldown per scanner', () => {
    handleLine('Scanner 1 was tripped by A (Cop).');
    handleLine('Scanner 1 was tripped by A (Cop).');
    handleLine('Scanner 2 was tripped by B (Cop).');
    const scanner = getAlertsState().feed.filter(f => f.module === 'scanner');
    expect(scanner).toHaveLength(2);
    expect(getAlertsState().last.scanner?.text).toBe('Scanner 2 tripped by B (Cop)');
  });

  it('marks alerts from a switched-off module as muted', () => {
    updateSettings({ enabled: { scanner: true, territory: false, payouts: true } });
    handleLine('Your gang territory Beach is being captured!');
    expect(getAlertsState().feed[0]).toMatchObject({ module: 'territory', muted: true });
    expect(getAlertsState().last.territory).toBeUndefined();
  });

  it('runs a full payout round', async () => {
    updateSettings({ taxRate: 10 });
    handleLine('[Printer] You withdrew $10,000');
    expect(await copyGive()).toBe('/give 9000');
    handleLine('[DarkRP] You gave Bob $9000');
    const { round } = getAlertsState();
    expect(round.payouts).toMatchObject([{ name: 'Bob', amount: 9000, tax: 10 }]);
    expect(round.withdrawals).toEqual([]);
    expect(JSON.parse(localStorage.getItem('po.alerts')!).round.payouts).toHaveLength(1);
  });
});

describe('AlertsPage', () => {
  beforeEach(() => { localStorage.clear(); resetForTests(); api.mockResolvedValue([]); });

  it('opens on the setup guide and warns about unsupported browsers', async () => {
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    // Guide shows Step 0 (tray setup) by default; navigate to Step 1 to see fallback section
    const nextButtons = screen.getAllByText('Next step');
    await userEvent.click(nextButtons[0]);
    expect(screen.getByText(/Turn on the console log/)).toBeInTheDocument();
    expect(screen.getByText("This browser can't watch files")).toBeInTheDocument();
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

  it('keeps sits, alerts and only the kills in a fight that involve us or the intruder', () => {
    const lines = ['PO_SIT_TAKEN', 'Lone killed Wolf using m9k_ak47', 'Scanner 2 was tripped by Raider (Thief).',
      'Raider killed Stranger using m9k_ak47', 'Random killed Stranger using m9k_ak47', 'Enemy killed Our Guy using m9k_ak47', 'x'.repeat(150) + ' killed Our Guy using m9k_ak47'];
    const events = historyEvents(lines, lines.map((_, i) => END + i * 1000), new Set(['our guy']));
    expect(events.map(e => e.kind === 'kill' ? `kill:${e.who}` : e.kind)).toEqual(['sit', 'scanner', 'kill:Raider', 'kill:Enemy']);
    expect(events[0].at).toBe(new Date(END).toISOString());
  });

  it('emits turfwar history events separately from territory', () => {
    const lines = ['Your gang territory Beach is being captured!', 'TURF WAR started for Park!'];
    expect(historyEvents(lines, [END, END + 1000], new Set()).map(e => `${e.kind}:${e.name}`)).toEqual(['territory:Beach', 'turfwar:Park']);
  });

  it('shows older turf alerts in the Territory tab without posting them', async () => {
    resetForTests(); api.mockReset(); api.mockResolvedValue({ saved: 1 });
    const cursor = { at: new Date(END).toISOString() } as never;
    await replayHistory({ type: 'history', lines: ['Your gang territory Car Park is being captured!'], modified: END, cursor, resumed: false } as never, {}, Promise.resolve());
    const s = getAlertsState();
    expect(s.turf.map(f => f.name)).toEqual(['Car Park']);
    expect(s.last.territory?.text).toBe('Car Park is being captured');
    expect(api.mock.calls.some(c => c[0] === '/member/game-alerts')).toBe(false);
  });

  it('re-reads the whole file without sits and says so in the feed', async () => {
    resetForTests(); api.mockReset(); api.mockResolvedValue({ saved: 1 });
    const cursor = { at: new Date(END).toISOString() } as never;
    const lines = ['PO_SIT_TAKEN', 'Scanner 2 was tripped by Raider (Thief).'];
    await replayHistory({ type: 'history', lines, modified: END, cursor, resumed: false } as never, {}, Promise.resolve(), true);
    const body = JSON.parse(api.mock.calls.find(c => c[0] === '/member/game-history')![1].body);
    expect(body.events.map((e: { kind: string }) => e.kind)).toEqual(['scanner']);
    expect(getAlertsState().feed[0].text.startsWith('Re-read whole file')).toBe(true);
  });

  it('parses the real turf win line and builds an import report', async () => {
    expect(parseLine('{orange MUTINY Turf} | {red Plinko 1000x} won the turf battle for {yellow Park}')).toEqual({ kind: 'turf_won', name: 'Park', who: 'Plinko 1000x' });
    resetForTests(); api.mockReset();
    api.mockResolvedValue({ saved: 1, by_kind: { turf_won: { saved: 1, dup: 0, old: 0, ignored: 0 } } });
    const cursor = { at: new Date(END).toISOString() } as never;
    const lines = ['{orange MUTINY Turf} | {red Plinko 1000x} won the turf battle for {yellow Park}'];
    await replayHistory({ type: 'history', lines, modified: END, cursor, resumed: false } as never, {}, Promise.resolve(), true);
    const s = getAlertsState();
    expect(s.report?.byKind.turf_won).toEqual({ found: 1, saved: 1, dup: 0, old: 0, ignored: 0 });
    expect(s.report?.turf[0]).toMatchObject({ name: 'Park', winner: 'Plinko 1000x' });
    expect(s.reportOpen).toBe(true);
  });

  it('keeps the last report when a later read finds nothing new', async () => {
    resetForTests(); api.mockReset(); api.mockResolvedValue({ saved: 1 });
    const cursor = { at: new Date(END).toISOString() } as never;
    const win = '{orange MUTINY Turf} | {red Plinko 1000x} won the turf battle for {yellow Park}';
    await replayHistory({ type: 'history', lines: [win], modified: END, cursor, resumed: false } as never, {}, Promise.resolve(), true);
    closeReport();
    const before = getAlertsState().report;
    expect(before).not.toBeNull();
    await replayHistory({ type: 'history', lines: [], modified: END, cursor, resumed: true } as never, { at: new Date(END).toISOString() }, Promise.resolve());
    expect(getAlertsState().report).toBe(before);
    expect(getAlertsState().reportOpen).toBe(false);
  });

  it('caps the report turf list at 200 entries', async () => {
    resetForTests(); api.mockReset(); api.mockResolvedValue({ saved: 1 });
    const cursor = { at: new Date(END).toISOString() } as never;
    const lines = Array.from({ length: 500 }, (_, i) => `{orange MUTINY Turf} | {red Winner} won the turf battle for {yellow Park ${i}}`);
    await replayHistory({ type: 'history', lines, modified: END, cursor, resumed: false } as never, {}, Promise.resolve(), true);
    const turf = getAlertsState().report!.turf;
    expect(turf).toHaveLength(200);
    expect(turf.at(-1)!.name).toBe('Park 499');
  });

  it('does not duplicate a turf fight when the same alert is replayed', async () => {
    resetForTests(); api.mockReset(); api.mockResolvedValue({ saved: 0 });
    const cursor = { at: new Date(END).toISOString() } as never;
    const message = { type: 'history', lines: ['Your gang territory Car Park is being captured!'], modified: END, cursor, resumed: false } as never;
    await replayHistory(message, {}, Promise.resolve(), true);
    await replayHistory(message, {}, Promise.resolve(), true);
    expect(getAlertsState().turf).toHaveLength(1);
  });

  it('waits a minute and retries when the server rate-limits, without an error line', async () => {
    resetForTests(); api.mockReset();
    api.mockRejectedValueOnce(new ApiError('Too many requests', 429)).mockResolvedValue({ saved: 1 });
    vi.useFakeTimers();
    try {
      const cursor = { at: new Date(END).toISOString() } as never;
      const done = replayHistory({ type: 'history', lines: ['Scanner 2 was tripped by Raider (Thief).'], modified: END, cursor, resumed: false } as never, {}, Promise.resolve(), true);
      await vi.advanceTimersByTimeAsync(60_000);
      await done;
      const calls = api.mock.calls.filter(c => c[0] === '/member/game-history');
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
  const open = () => renderWithProviders(<AlertsPage me={me} onChanged={() => {}} />);

  it('starts with no token and an ember generate button', async () => {
    open();
    expect(await screen.findByText('No token')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /generate token/i })).toHaveStyle('--button-bg: var(--mantine-color-orange-filled)');
  });
  it('shows the token once and copies it', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    open();
    await user.click(await screen.findByRole('button', { name: /generate token/i }));
    expect(await screen.findByText('po_secret')).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith('/member/console-token', { method: 'POST' });
    await user.click(screen.getByText('po_secret').parentElement!.querySelector('button')!);
    expect(write).toHaveBeenCalledWith('po_secret');
  });
  it('revokes and returns to no token', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: /generate token/i }));
    await user.click(await screen.findByRole('button', { name: /revoke/i }));
    expect(api).toHaveBeenCalledWith('/member/console-token', { method: 'DELETE' });
    expect(await screen.findByText('Token revoked')).toBeInTheDocument();
    expect(screen.queryByText('po_secret')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /revoke/i })).not.toBeInTheDocument();
  });
  it('shows errors', async () => {
    const user = userEvent.setup();
    open();
    api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') throw new ApiError('nope', 401);
      return [];
    });
    await user.click(await screen.findByRole('button', { name: /generate token/i }));
    expect(await screen.findByText(/session expired/i)).toBeInTheDocument();
    api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') throw new Error('Failed to fetch');
      return [];
    });
    await user.click(screen.getByRole('button', { name: /generate token/i }));
    expect(await screen.findByText('Failed to fetch')).toBeInTheDocument();
  });
});

describe('TrayTokenCard download button', () => {
  beforeEach(() => { localStorage.clear(); resetForTests(); api.mockReset(); api.mockResolvedValue([]); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it('probes the endpoint, shows 404/401 inline, downloads on success', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    const btn = () => screen.getByRole('button', { name: /download tray app/i });
    const stub = (status: number) => {
      const f = vi.fn(async () => new Response(null, { status }));
      vi.stubGlobal('fetch', f);
      return f;
    };

    const f404 = stub(404);
    await user.click(await screen.findByRole('button', { name: /download tray app/i }));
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

  it('leaves the local file picker round alone when the tray is not active', async () => {
    handleLine('[Printer] You withdrew $5,000');
    const before = getAlertsState().round.withdrawals;
    expect(before).toHaveLength(1);
    api.mockResolvedValue({ id: null, tray_active: false, withdrawals: [], payments: [] });
    await syncPayoutRound();
    expect(getAlertsState().round.withdrawals).toEqual(before);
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
