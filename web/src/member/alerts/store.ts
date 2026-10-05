import { useSyncExternalStore } from 'react';
import { ApiError, api } from '../../api';
import {
  AlertModule, FIGHT_WINDOW_MS, LineEvent, Round, applyPayment, clampTax, emptyRound, estimateTimes, giveCommand, historyEvents, parseLine,
  reportBody, roundNet, roundTotal,
} from './engine';
import type { Cursor, TailMessage } from './tail.worker';

// Game Alerts runtime: tails the member's Garry's Mod console.log in the browser (File System Access API),
// plays sounds, and reports alerts to the server, which has the bot post each event to Discord once.
// Lives outside React so the watch keeps running across member pages.

export type Settings = {
  enabled: Record<AlertModule, boolean>;
  share: boolean;  // report alerts so the bot posts them in the Discord alert channels
  cooldownSec: number;
  volume: number;
  voice: boolean;
  taxRate: number;
};
/** A territory under attack, with the kills involving gang members since the alert. */
export type TurfFight = { name: string; start: number; last: number; kills: number; deaths: number };
export type FeedItem = { id: number; ts: number; module: AlertModule | 'raid' | 'sit' | 'system'; text: string; muted?: boolean };
export type ImportReport = {
  at: string; full: boolean; lines: number; from?: number; to?: number;
  byKind: Record<string, { found: number; saved: number; dup: number; old: number; ignored: number }>;
  turf: { name: string; at: string; winner?: string; kind?: string }[];  // kind: territory = alert, turfwar = war, turf_won = result
  errors: string[]; failed: boolean;
};
export type AlertsState = {
  status: 'idle' | 'live' | 'error';
  statusText: string;
  fileName: string;
  lines: number;
  settings: Settings;
  round: Round;
  feed: FeedItem[];
  last: Partial<Record<AlertModule, FeedItem>>;
  turf: TurfFight[];  // newest first
  sits: number;  // this member's sits since Monday or their own reset (from the server)
  replaying: boolean;  // older lines are being read and saved
  report: ImportReport | null;  // last import, kept so it can be opened again
  reportOpen: boolean;
};

const STORAGE_KEY = 'po.alerts';
const REPORT_KEY = 'po.alerts.report';  // apart from settings: a big report must never block saving them
const REPORT_TURF_MAX = 200;
// Kills are only interesting right after someone trips a scanner: they show how the raid went.
const RAID_WINDOW_MS = FIGHT_WINDOW_MS;

const defaultSettings: Settings = {
  enabled: { scanner: true, territory: true, payouts: true },
  share: true,
  cooldownSec: 10,
  volume: 80,
  voice: true,
  taxRate: 0,
};

function loadSaved(): { settings: Settings; round: Round; report: ImportReport | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const s = { ...saved.settings };
    delete s.webhooks;  // from the first version; the server posts to Discord now
    return {
      settings: { ...defaultSettings, ...s, enabled: { ...defaultSettings.enabled, ...s.enabled } },
      round: saved.round ? { ...emptyRound(), ...saved.round } : emptyRound(),  // fallback to localStorage when tray is inactive
      report: JSON.parse(localStorage.getItem(REPORT_KEY) || 'null'),
    };
  } catch {
    return { settings: defaultSettings, round: emptyRound(), report: null };
  }
}

let state: AlertsState = { status: 'idle', statusText: 'Not connected', fileName: '', lines: 0, feed: [], last: {}, turf: [], sits: 0, replaying: false, reportOpen: false, ...loadSaved() };
const listeners = new Set<() => void>();

function set(patch: Partial<AlertsState>) {
  state = { ...state, ...patch };
  if ('settings' in patch) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: state.settings, round: state.round })); } catch { /* private mode */ }
  }
  if ('round' in patch) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: state.settings, round: state.round })); } catch { /* private mode */ }
  }
  if ('report' in patch && state.report) {
    state = { ...state, report: { ...state.report, turf: state.report.turf.slice(-REPORT_TURF_MAX) } };
    try { localStorage.setItem(REPORT_KEY, JSON.stringify(state.report)); } catch { /* quota or private mode */ }
  }
  listeners.forEach(l => l());
}

export const getAlertsState = () => state;

export function useAlerts() {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => state);
}

let feedId = 0;
function log(module: FeedItem['module'], text: string, muted = false) {
  const item = { id: ++feedId, ts: Date.now(), module, text, muted };
  const last = (module === 'scanner' || module === 'territory' || module === 'payouts') && !muted ? { ...state.last, [module]: item } : state.last;
  set({ feed: [item, ...state.feed].slice(0, 100), last });
}

// ─────────── Sound ───────────

let ctx: AudioContext | null = null;
/** Browsers only allow audio after a click, so every button that starts watching or tests calls this. */
export function primeAudio() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
}

const tones: Record<AlertModule, [number, number, number][]> = {
  // [frequency Hz, start s, duration s]
  scanner: [[1320, 0, 0.12], [1320, 0.18, 0.12], [1320, 0.36, 0.12], [1760, 0.54, 0.25]],
  territory: [[660, 0, 0.3], [880, 0.3, 0.3], [660, 0.6, 0.3], [880, 0.9, 0.3], [660, 1.2, 0.3], [880, 1.5, 0.4]],
  payouts: [[988, 0, 0.1], [1319, 0.1, 0.35]],
};

export function playAlert(module: AlertModule, speech?: string) {
  if (!ctx) return;
  const volume = state.settings.volume / 100;
  const now = ctx.currentTime;
  for (const [freq, start, dur] of tones[module]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = module === 'territory' ? 'sawtooth' : 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(0.25 * volume + 0.0001, now + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.05);
  }
  if (speech && state.settings.voice && 'speechSynthesis' in window && volume > 0) {
    const utterance = new SpeechSynthesisUtterance(speech);
    utterance.volume = volume;
    utterance.rate = 1.05;
    setTimeout(() => speechSynthesis.speak(utterance), tones[module].at(-1)![1] * 1000 + 300);
  }
}

// ─────────── Discord (through the server) ───────────

const kindLabel: Record<LineEvent['kind'], string> = { scanner: 'Scanner', territory: 'Territory', turfwar: 'Turf war', turf_won: 'Turf result', payment: 'Payout', withdrawal: 'Payout', kill: 'Kill', sit: 'Sit' };

// Sits that could not be sent, with when they happened; retried with the next cursor save.
const unsentSits: string[] = [];

/** Sits are a personal counter, whatever the Discord setting: never posted, only the member sees them. */
async function reportSit() {
  const at = new Date().toISOString();
  try {
    const result = await api('/member/sits', { method: 'POST' });
    saveCursor();  // a counted sit is never read again from the log
    if (result?.duplicate) return;
    set({ sits: state.sits + 1 });
    log('sit', `Sit counted (${state.sits} this week)`);
  } catch (e) {
    unsentSits.push(at);
    log('system', `Could not count the sit (${(e as Error).message}) — trying again in 30 seconds.`);
  }
}

async function retrySits() {
  if (!unsentSits.length) return;
  const events = unsentSits.map(at => ({ kind: 'sit', at }));
  try {
    const result = await api('/member/game-history', { method: 'POST', body: JSON.stringify({ events }) });
    unsentSits.splice(0, events.length);
    if (result.saved) log('sit', `${result.saved} missed ${result.saved === 1 ? 'sit' : 'sits'} counted`);
    loadMySits();
  } catch { /* next time */ }
}

export async function adjustSits(delta: 1 | -1) {
  const result = await api('/member/sits/adjust', { method: 'POST', body: JSON.stringify({ delta }) });
  set({ sits: result.sits });
}

// ─────────── Reading position (so lines are never counted twice) ───────────

let cursor: Cursor | null = null;
let cursorSaved = '';
let historyPending = false;  // the live position is only saved once the older lines are in
let cursorTimer: ReturnType<typeof setInterval> | null = null;

async function saveCursor() {
  await retrySits();
  const body = cursor && JSON.stringify(cursor);
  if (!body || historyPending || body === cursorSaved || unsentSits.length) return;
  try { await api('/member/log-cursor', { method: 'PUT', body }); cursorSaved = body; } catch { /* next time */ }
}

/** Show older turf alerts in the Territory tab (no sound, not reported: the server already has them). Events are oldest first. */
function seedTurf(territory: { at: string; name?: string; kind?: string }[]) {
  let turf = state.turf, last = state.last.territory;
  for (const e of territory) {
    const ts = Date.parse(e.at), name = e.name ?? '(unknown)';
    const current = turf.find(f => f.name === name && ts >= f.start - RAID_WINDOW_MS && ts <= f.last + RAID_WINDOW_MS);
    turf = current ? turf.map(f => f === current ? { ...f, start: Math.min(f.start, ts), last: Math.max(f.last, ts) } : f) : [{ name, start: ts, last: ts, kills: 0, deaths: 0 }, ...turf].slice(0, 10);
    if (!last || ts >= last.ts) last = { id: ++feedId, ts, module: 'territory', text: e.kind === 'turfwar' ? `Turf war started for ${name}` : `${name} is being captured` };
  }
  if (territory.length) set({ turf, last: last ? { ...state.last, territory: last } : state.last });
}

/** Lines written while the page was closed: saved for the stats, never posted, no sounds. */
export async function replayHistory(message: Extract<TailMessage, { type: 'history' }>, since: Partial<Cursor>, names: Promise<void>, full = false) {
  await names;
  const start = message.resumed && since.at ? Date.parse(since.at) : undefined;
  const times = estimateTimes(message.lines, message.modified, start);
  const all = historyEvents(message.lines, times, gangNames);
  const events = full ? all.filter(e => e.kind !== 'sit') : all;  // sits are already counted
  const count = (kind: string) => events.filter(e => e.kind === kind).length;
  let saved = 0;
  const errors: string[] = [];
  const byKind: ImportReport['byKind'] = {};
  for (const e of events) (byKind[e.kind] ??= { found: 0, saved: 0, dup: 0, old: 0, ignored: 0 }).found++;
  const makeReport = (failed: boolean): ImportReport => ({
    at: new Date().toISOString(), full, lines: message.lines.length, from: times[0], to: times.at(-1), byKind, errors, failed,
    turf: events.filter(e => e.kind === 'territory' || e.kind === 'turfwar' || e.kind === 'turf_won').map(e => ({ name: e.name, at: e.at, winner: e.who, kind: e.kind })),
  });
  try {
    const parts = Math.max(1, Math.ceil(events.length / 300));
    for (let i = 0; i === 0 || i < events.length; i += 300) {
      const last = i + 300 >= events.length;
      const body = JSON.stringify({ events: events.slice(i, i + 300), ...(last && { cursor: message.cursor }) });
      for (let attempt = 1; ; attempt++) {
        try {
          const result = await api('/member/game-history', { method: 'POST', body });
          saved += result?.saved ?? 0;
          for (const [kind, c] of Object.entries<Record<string, number>>(result?.by_kind ?? {})) {
            const t = byKind[kind] ??= { found: 0, saved: 0, dup: 0, old: 0, ignored: 0 };
            t.saved += c.saved; t.dup += c.dup; t.old += c.old; t.ignored += c.ignored;
          }
          break;
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 429 || attempt >= 5) throw e;
          const wait = `Waiting for the rate limit (part ${i / 300 + 1}/${parts})`;
          errors.push(wait);
          log('system', `Re-read whole file: ${wait.toLowerCase()}…`);
          await new Promise(r => setTimeout(r, 60_000));
        }
      }
    }
    cursorSaved = JSON.stringify(message.cursor);
    historyPending = false;
    saveCursor();
  } catch (e) {
    log('system', `Could not save the older lines (${(e as Error).message}) — they are read again next time you connect.`);
    errors.push((e as Error).message);
    set({ replaying: false, report: makeReport(true), reportOpen: true });
    return;
  }
  seedTurf(events.filter(e => e.kind === 'territory' || e.kind === 'turfwar'));
  if (full || events.length || errors.length) set({ replaying: false, report: makeReport(false), reportOpen: full || saved > 0 || errors.length > 0 });
  else set({ replaying: false });  // nothing new: keep the last report
  if (full) {
    log('system', `Re-read whole file: ${message.lines.length.toLocaleString()} lines — ${count('scanner')} scanner trips, ${count('territory')} turf alerts, ${count('turfwar')} turf wars, ${count('kill')} kills; ${saved} new saved, rest already on record. Sits skipped (already counted).`);
    return;
  }
  if (!message.lines.length) return;
  const found = [[count('sit'), 'sit'], [count('scanner'), 'scanner trip'], [count('territory'), 'turf alert'], [count('turfwar'), 'turf war'], [count('kill'), 'kill']]
    .filter(([n]) => n).map(([n, label]) => `${n} ${label}${n === 1 ? '' : 's'}`);
  log('system', `Read ${message.lines.length.toLocaleString()} older lines${message.resumed ? ' since last time' : ''}: `
    + (found.length ? `${found.join(', ')} saved for the stats (not posted).` : 'nothing missed.'));
  if (count('sit')) loadMySits();
}

async function report(ev: LineEvent, tax = 0) {
  if (!state.settings.share) return;
  try {
    // Kills have their own endpoint and rate limit, so a busy fight never blocks a scanner alert.
    const result = ev.kind === 'kill'
      ? await api('/member/game-kills', { method: 'POST', body: JSON.stringify({ killer: ev.killer, victim: ev.victim, weapon: ev.weapon }) })
      : await api('/member/game-alerts', { method: 'POST', body: JSON.stringify(reportBody(ev, tax)) });
    // Kills are merged quietly: they are never posted, only logged for staff.
    if (result?.duplicate && ev.kind !== 'kill' && ev.kind !== 'turf_won') log('system', `${kindLabel[ev.kind]} alert was already posted to Discord — not posted twice.`);
  } catch (e) {
    log('system', `Could not send the ${kindLabel[ev.kind].toLowerCase()} alert: ${(e as Error).message}`);
  }
}

// ─────────── Line handling ───────────

const lastFired: Record<string, number> = {};
const cooledDown = (key: string) => {
  const now = Date.now();
  if (lastFired[key] && now - lastFired[key] < state.settings.cooldownSec * 1000) return false;
  lastFired[key] = now;
  return true;
};

let lastTripAt = 0;
let lastTurfAt = 0;
// Who tripped a scanner recently, and the gang's in-game names (casefolded): a raid kill must involve one of them.
const trippers = new Map<string, number>();
let gangNames = new Set<string>();

export const openReport = () => set({ reportOpen: true });
export const closeReport = () => set({ reportOpen: false });

export async function loadMySits() {
  try { set({ sits: (await api('/member/game-stats')).sits }); } catch { /* keep the last count */ }
}

export async function resetMySits() {
  await api('/member/sits/reset', { method: 'POST' });
  set({ sits: 0 });
  log('sit', 'Sit counter reset.');
}

export async function loadPayoutRound() {
  try {
    const data = await api('/member/payout-round');
    const trayActive = data?.tray_active ?? false;
    if (trayActive) {
      // Tray is active: use server state
      if (data && data.id) {
        set({ round: { withdrawals: data.withdrawals || [], payouts: data.payments || [], copiedAmount: data.copied_amount, tray_active: true, ignored: data.last_ignored_payment ?? null } });
      } else {
        set({ round: { ...emptyRound(), tray_active: true } });
      }
    } else {
      // Tray is inactive: use localStorage fallback
      const saved = loadSaved();
      set({ round: { ...saved.round, tray_active: false } });
    }
  } catch { /* keep the last round */ }
}

/** Polled while the payout tab is open. When the tray is feeding the server, show the server's round; otherwise leave the
 *  local (file picker) round alone so the fallback keeps working exactly as before. */
export async function syncPayoutRound() {
  try {
    const data = await api('/member/payout-round');
    if (data?.tray_active) {
      set({ round: { withdrawals: data.withdrawals || [], payouts: data.payments || [], copiedAmount: data.copied_amount ?? null, tray_active: true, ignored: data.last_ignored_payment ?? null } });
    } else if (state.round.tray_active) {
      set({ round: { ...state.round, tray_active: false } });
    }
  } catch { /* keep the last round */ }
}

export async function loadGangNames() {
  try { gangNames = new Set(await api('/member/game-names')); } catch { /* keep the last list */ }
}

const isOurs = (name: string) => gangNames.has(name.toLowerCase());

/** Every kill on the server is in the log; only kills during a raid or turf fight that involve us or the intruder matter. */
function fightKill(killer: string, victim: string) {
  const now = Date.now();
  const raid = now - lastTripAt <= RAID_WINDOW_MS, turf = now - lastTurfAt <= RAID_WINDOW_MS;
  if (!raid && !turf) return false;
  if (turf) return true; // turf fight: keep every kill
  return [killer, victim].some(name => isOurs(name) || (raid && now - (trippers.get(name.toLowerCase()) ?? 0) <= RAID_WINDOW_MS));
}

function startTurfFight(name: string) {
  const now = Date.now();
  lastTurfAt = now;
  const current = state.turf.find(f => f.name === name && now - f.last <= RAID_WINDOW_MS);
  set({ turf: current
    ? state.turf.map(f => f === current ? { ...f, last: now } : f)
    : [{ name, start: now, last: now, kills: 0, deaths: 0 }, ...state.turf].slice(0, 10) });
}

/** Count a kill in the turf fight that is still going, unless a scanner trip happened more recently (then it's a raid kill). */
function countTurfKill(killer: string, victim: string) {
  const now = Date.now();
  const fight = state.turf.find(f => now - f.last <= RAID_WINDOW_MS);
  if (!fight || lastTripAt > fight.last) return;
  const won = isOurs(killer) && !isOurs(victim), lost = isOurs(victim) && !isOurs(killer);
  if (!won && !lost) return;
  set({ turf: state.turf.map(f => f === fight ? { ...f, last: now, kills: f.kills + (won ? 1 : 0), deaths: f.deaths + (lost ? 1 : 0) } : f) });
}

const moduleOf = (ev: LineEvent): AlertModule =>
  ev.kind === 'scanner' || ev.kind === 'kill' ? 'scanner' : ev.kind === 'territory' || ev.kind === 'turfwar' || ev.kind === 'turf_won' ? 'territory' : 'payouts';

export function handleLine(line: string) {
  const ev = parseLine(line);
  if (!ev) return;
  if (ev.kind === 'sit') {
    reportSit();
    return;
  }
  if (ev.kind === 'kill') {
    if (!fightKill(ev.killer, ev.victim)) return;
    log('raid', `${ev.killer} killed ${ev.victim} (${ev.weapon})`);
    countTurfKill(ev.killer, ev.victim);
    report(ev);
    return;
  }
  if (ev.kind === 'turf_won') {
    report(ev);
    log('territory', `${ev.who} won the turf battle for ${ev.name}`, true);
    return;
  }
  const module = moduleOf(ev);
  const muted = !state.settings.enabled[module];

  if (ev.kind === 'scanner') {
    lastTripAt = Date.now();
    trippers.set(ev.who.toLowerCase(), lastTripAt);
    if (!cooledDown(`scanner:${ev.num}`)) return;
    const text = `Scanner ${ev.num} tripped by ${ev.who}${ev.job ? ` (${ev.job})` : ''}`;
    report(ev);  // still shared when this member's own sound is off
    if (muted) return log(module, text, true);
    log(module, text);
    playAlert(module, `Scanner ${ev.num} tripped`);
  } else if (ev.kind === 'territory' || ev.kind === 'turfwar') {
    const war = ev.kind === 'turfwar';
    startTurfFight(ev.name);
    if (!cooledDown(`${ev.kind}:${ev.name}`)) return;
    const text = war ? `Turf war started for ${ev.name}` : `${ev.name} is being captured`;
    report(ev);
    if (muted) return log(module, text, true);
    log(module, text);
    playAlert(module, text);
  } else if (ev.kind === 'withdrawal') {
    const label = ev.src === 'bot' ? 'Bot rack' : 'Printer';
    if (muted) return log(module, `${label} withdrawal $${ev.amount.toLocaleString()} ignored (payouts off)`, true);
    const round = { ...state.round, withdrawals: [...state.round.withdrawals, { ts: Date.now(), amount: ev.amount, src: ev.src }].slice(-500) };
    set({ round });
    log(module, `${label} +$${ev.amount.toLocaleString()} — collected $${roundTotal(round).toLocaleString()}`);
  } else {
    if (muted) return log(module, `Payment $${ev.amount.toLocaleString()} to ${ev.name} ignored (payouts off)`, true);
    const rate = clampTax(state.settings.taxRate);
    const { round, result } = applyPayment(state.round, ev.name, ev.amount, rate);
    if (result === 'no-copy') return log('system', `Paid ${ev.name} $${ev.amount.toLocaleString()} — not recorded, copy the /give command first.`);
    if (result === 'mismatch') {
      return log('system', `Paid ${ev.name} $${ev.amount.toLocaleString()} — not recorded, the copied amount was $${state.round.copiedAmount?.toLocaleString()}.`);
    }
    set({ round });
    log(module, `Payout recorded: ${ev.name} $${ev.amount.toLocaleString()}${ev.tip ? ' via tip jar' : ''}${rate ? ` · ${rate}% tax kept` : ''}`);
    playAlert(module);
    report(ev, rate);
  }
}

// ─────────── Console.log tailer ───────────

type FileHandle = { name: string; getFile(): Promise<File> };
type PickerWindow = Window & { showOpenFilePicker?: (opts: object) => Promise<FileHandle[]> };

export const canWatchFiles = () => typeof window !== 'undefined' && typeof (window as PickerWindow).showOpenFilePicker === 'function';

let worker: Worker | null = null;
let namesTimer: ReturnType<typeof setInterval> | null = null;

let handle: FileHandle | null = null;
let historyStart: { since: Partial<Cursor>; names: Promise<void>; full: boolean } = { since: {}, names: Promise.resolve(), full: false };

function onWorkerMessage(event: MessageEvent<TailMessage>) {
  const message = event.data;
  if (message.type === 'history') {
    cursor = message.cursor;
    replayHistory(message, historyStart.since, historyStart.names, historyStart.full);
  } else if (message.type === 'lines') {
    cursor = message.cursor;
    for (const line of message.lines) handleLine(line);
    set({ lines: state.lines + message.lines.length });
  } else if (message.type === 'reset') {
    log('system', 'console.log was reset (game restarted) — still watching.');
  } else if (message.type === 'error') {
    if (state.status !== 'error') set({ status: 'error', statusText: 'Cannot read the file anymore — open it again', replaying: false });
    else if (state.replaying) set({ replaying: false });
  } else if (state.status !== 'live') {
    set({ status: 'live', statusText: 'Watching live' });
  }
}

export const pickConsoleLog = () => pick();

async function pick(full = false) {
  primeAudio();
  const picker = (window as PickerWindow).showOpenFilePicker;
  if (!picker) return;
  let picked: FileHandle;
  try {
    [picked] = await picker({ types: [{ description: 'Game console log', accept: { 'text/plain': ['.log', '.txt'] } }] });
  } catch {
    return; // closed the picker
  }
  await startWatching(picked, full);
}

async function startWatching(h: FileHandle, full = false) {
  handle = h;
  await stopWatching(false);  // the old position must be saved before it is read back
  const since: Partial<Cursor> = full ? {} : await api('/member/log-cursor').catch(() => ({}));
  historyStart = { since, names: loadGangNames(), full };
  historyPending = true;
  worker ??= new Worker(new URL('./tail.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = onWorkerMessage;
  worker.postMessage({ type: 'start', handle: h, cursor: since });
  namesTimer = setInterval(loadGangNames, 5 * 60 * 1000);
  cursorTimer = setInterval(saveCursor, 30 * 1000);
  set({ status: 'live', statusText: 'Watching live', fileName: h.name, lines: 0, replaying: true });
  log('system', full ? `Re-reading whole file ${h.name}…` : `Now watching ${h.name}.`);
}

/** Read the whole console.log again (already-saved events are deduped by the server). */
export function rereadConsoleLog() {
  return state.status === 'live' && handle ? startWatching(handle, true) : pick(true);
}

export function stopWatching(announce = true) {
  worker?.postMessage({ type: 'stop' });
  if (namesTimer) clearInterval(namesTimer);
  namesTimer = null;
  if (cursorTimer) clearInterval(cursorTimer);
  cursorTimer = null;
  const last = cursor;
  const saved = saveCursor().finally(() => { if (cursor === last) cursor = null; });
  if (announce) {
    set({ status: 'idle', statusText: 'Not connected', fileName: '', replaying: false });
    log('system', 'Stopped watching.');
  } else set({ replaying: false });
  return saved;
}

// ─────────── Settings & payout actions ───────────

export function updateSettings(patch: Partial<Settings>) {
  set({ settings: { ...state.settings, ...patch } });
}

export async function copyGive(): Promise<string> {
  const command = giveCommand(state.round, state.settings.taxRate);
  const amount = roundNet(state.round, state.settings.taxRate);
  try {
    await api('/member/payout-round/set-amount', { method: 'POST', body: JSON.stringify({ amount }) });
    set({ round: { ...state.round, copiedAmount: amount } });
  } catch (e) {
    log('system', `Could not save the copied amount: ${(e as Error).message}`);
  }
  log('system', `Copied ${command} — waiting for the matching payment.`);
  return command;
}

export async function resetRound() {
  try {
    await api('/member/payout-round/close', { method: 'POST' });
    set({ round: emptyRound() });
  } catch (e) {
    log('system', `Could not close the payout round: ${(e as Error).message}`);
  }
  log('system', 'Payout round reset.');
}

export async function requestPayoutReRead() {
  try {
    await api('/member/payout-round/request-re-read', { method: 'POST' });
    log('system', 'Re-read requested — tray will re-read the entire console.log');
  } catch (e) {
    log('system', `Could not request re-read: ${(e as Error).message}`);
  }
}

/** Test helper: back to a clean, disconnected state. */
export function resetForTests() {
  stopWatching(false);
  for (const key of Object.keys(lastFired)) delete lastFired[key];
  lastTripAt = 0;
  lastTurfAt = 0;
  trippers.clear();
  cursor = null;
  cursorSaved = '';
  historyPending = false;
  unsentSits.length = 0;
  gangNames = new Set();
  state = { status: 'idle', statusText: 'Not connected', fileName: '', lines: 0, feed: [], last: {}, turf: [], sits: 0, replaying: false, report: null, reportOpen: false, settings: defaultSettings, round: emptyRound() };
}
