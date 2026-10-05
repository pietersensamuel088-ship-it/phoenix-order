import { useSyncExternalStore } from 'react';
import { ApiError, api } from '../../api';
import { AlertModule, FIGHT_WINDOW_MS, Round, SIT_MARKER, clampTax, emptyRound, estimateTimes, giveCommand, roundNet } from './engine';
import type { Cursor, TailMessage } from './tail.worker';

// Game Alerts runtime: tails the member's Garry's Mod console.log in the browser (File System Access API) and sends the lines
// to the server, which parses them. Feed, sounds and the payout round all come from the server's answer.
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

function loadSaved(): { settings: Settings; report: ImportReport | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const s = { ...saved.settings };
    delete s.webhooks;  // from the first version; the server posts to Discord now
    return {
      settings: { ...defaultSettings, ...s, enabled: { ...defaultSettings.enabled, ...s.enabled } },
      report: JSON.parse(localStorage.getItem(REPORT_KEY) || 'null'),
    };
  } catch {
    return { settings: defaultSettings, report: null };
  }
}

let state: AlertsState = { status: 'idle', statusText: 'Not connected', fileName: '', lines: 0, feed: [], last: {}, turf: [], sits: 0, replaying: false, reportOpen: false, round: emptyRound(), ...loadSaved() };
const listeners = new Set<() => void>();

function set(patch: Partial<AlertsState>) {
  state = { ...state, ...patch };
  if ('settings' in patch) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: state.settings })); } catch { /* private mode */ }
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

// ─────────── Sits ───────────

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
  const body = cursor && JSON.stringify(cursor);
  if (!body || historyPending || body === cursorSaved || pending.length) return;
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

// ─────────── Line handling ───────────

const lastFired: Record<string, number> = {};
const cooledDown = (key: string) => {
  const now = Date.now();
  if (lastFired[key] && now - lastFired[key] < state.settings.cooldownSec * 1000) return false;
  lastFired[key] = now;
  return true;
};

// The gang's in-game names (casefolded), to count turf kills for and against us.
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

/** The round lives on the server (the tray and this page both feed it). */
export async function syncPayoutRound() {
  try {
    const data = await api('/member/payout-round');
    const tray_active = !!data?.tray_active;
    set({ round: data?.id
      ? { id: data.id, withdrawals: data.withdrawals || [], payouts: data.payments || [], copiedAmount: data.copied_amount ?? null, tray_active, ignored: data.last_ignored_payment ?? null }
      : { ...emptyRound(), tray_active } });
  } catch { /* keep the last round */ }
}

export async function loadGangNames() {
  try { gangNames = new Set(await api('/member/game-names')); } catch { /* keep the last list */ }
}

const isOurs = (name: string) => gangNames.has(name.toLowerCase());

function startTurfFight(name: string) {
  const now = Date.now();
  const current = state.turf.find(f => f.name === name && now - f.last <= RAID_WINDOW_MS);
  set({ turf: current
    ? state.turf.map(f => f === current ? { ...f, last: now } : f)
    : [{ name, start: now, last: now, kills: 0, deaths: 0 }, ...state.turf].slice(0, 10) });
}

/** Count a kill in the turf fight that is still going. */
function countTurfKill(killer: string, victim: string) {
  const now = Date.now();
  const fight = state.turf.find(f => now - f.last <= RAID_WINDOW_MS);
  if (!fight) return;
  const won = isOurs(killer) && !isOurs(victim), lost = isOurs(victim) && !isOurs(killer);
  if (!won && !lost) return;
  set({ turf: state.turf.map(f => f === fight ? { ...f, last: now, kills: f.kills + (won ? 1 : 0), deaths: f.deaths + (lost ? 1 : 0) } : f) });
}

// ─────────── Sending lines to the server ───────────

type Line = { at: number; text: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ServerEvent = { kind: string; text: string; status: string; info: Record<string, any>; at: number };
type ByKind = Record<string, { saved: number; dup: number; old: number; ignored: number }>;

const BATCH = 500;       // the server takes at most 500 lines per request
const LIVE_FLUSH = 200;  // live lines go out at this many, or after a second
const HISTORY_AGE = 61;  // seconds: same as the tray, so old lines never count as live

let rules: string[] | null = null;  // the server's line filter; null = send everything
let rulesVersion = '';
let pending: Line[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let trayNoticed = false;
const nowSec = () => Math.floor(Date.now() / 1000);

export async function loadRules() {
  try {
    const data = await api('/member/console-filter-rules');
    rules = Array.isArray(data?.contains) ? data.contains : null;
    rulesVersion = String(data?.version ?? '');
  } catch { rules = null; }
}

const wanted = (text: string) => !rules || rules.some(r => text.includes(r));

async function ingest(lines: Line[], sentAt: number) {
  const result = await api('/member/log-ingest', { method: 'POST', body: JSON.stringify({ sent_at: sentAt, rules_version: rulesVersion, lines }) });
  if (result?.tray && !trayNoticed) {
    trayNoticed = true;
    log('system', 'Tray app is sending your log — this tab plays sounds.');
  }
  return result;
}

const moduleOf = (kind: string): AlertModule | null =>
  kind === 'scanner' || kind === 'kill' ? 'scanner'
    : kind === 'territory' || kind === 'turfwar' || kind === 'turf_won' ? 'territory'
      : kind === 'withdrawal' || kind === 'payment' || kind === 'payout' || kind === 'round' ? 'payouts' : null;

/** Feed, sounds and round refresh from what the server says happened. */
function handleEvents(events: ServerEvent[]) {
  let sync = false, sit = false;
  for (const { kind, text, status, info } of events) {
    if (status === 'ignored') {
      if (kind === 'payment') log('system', `${text} — not recorded${info.reason ? ` (${info.reason})` : ''}.`);
      continue;
    }
    if (status !== 'saved' && status !== 'dup' && status !== 'tray') continue;  // history and old lines never show or sound
    if (kind === 'sit') {
      if (status !== 'dup') { sit = true; log('sit', 'Sit counted'); }
      continue;
    }
    const module = moduleOf(kind);
    if (!module) continue;
    const muted = !state.settings.enabled[module];
    if (kind === 'kill') {
      log('raid', text);
      countTurfKill(info.killer, info.victim);
      continue;
    }
    if (kind === 'turf_won') { log('territory', text, true); continue; }
    if (kind === 'scanner' && !cooledDown(`scanner:${info.num}`)) continue;
    if (kind === 'territory' || kind === 'turfwar') {
      startTurfFight(info.name);
      if (!cooledDown(`${kind}:${info.name}`)) continue;
    }
    if (module === 'payouts') sync = true;
    log(module, text, muted);
    if (muted) continue;
    if (kind === 'scanner') playAlert(module, `Scanner ${info.num} tripped`);
    else if (kind === 'territory' || kind === 'turfwar') playAlert(module, text);
    else if (kind === 'payment' && status === 'saved') playAlert(module);
  }
  if (sync) syncPayoutRound();
  if (sit) loadMySits();
}

/** Live lines: drop what the server would ignore, then send in batches. */
export function queueLines(lines: string[]) {
  const at = nowSec();
  for (const text of lines) if (wanted(text)) pending.push({ at, text });
  if (!pending.length) return;
  if (pending.length >= LIVE_FLUSH) void flushLines();
  else flushTimer ??= setTimeout(flushLines, 1000);
}

export async function flushLines() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  while (pending.length) {
    const batch = pending.splice(0, BATCH);
    try {
      const result = await ingest(batch, nowSec());
      handleEvents(result?.events ?? []);
    } catch (e) {
      pending = [...batch, ...pending].slice(0, 2000);  // ponytail: gives up on lines past 2000 queued while the server is down
      log('system', `Could not send the log lines (${(e as Error).message}) — trying again.`);
      flushTimer ??= setTimeout(flushLines, 5000);
      return;
    }
  }
}

/** Lines written while the page was closed: saved for the stats by the server, never posted, no sounds. */
export async function replayHistory(message: Extract<TailMessage, { type: 'history' }>, since: Partial<Cursor>, full = false) {
  const start = message.resumed && since.at ? Date.parse(since.at) : undefined;
  const times = estimateTimes(message.lines, message.modified, start);
  const sentAt = nowSec();
  const lines: Line[] = [];
  message.lines.forEach((text, i) => {
    if (!wanted(text) || (full && text.trim() === SIT_MARKER)) return;  // sits are already counted
    lines.push({ at: Math.min(Math.floor(times[i] / 1000), sentAt - HISTORY_AGE), text });
  });
  const errors: string[] = [];
  const byKind: ImportReport['byKind'] = {};
  const turf: ImportReport['turf'] = [];
  let saved = 0;
  const makeReport = (failed: boolean): ImportReport => ({
    at: new Date().toISOString(), full, lines: message.lines.length, from: times[0], to: times.at(-1), byKind, errors, failed, turf,
  });
  const count = (kind: string) => byKind[kind]?.found ?? 0;
  try {
    const parts = Math.max(1, Math.ceil(lines.length / BATCH));
    for (let i = 0; i < lines.length; i += BATCH) {
      for (let attempt = 1; ; attempt++) {
        try {
          const result = await ingest(lines.slice(i, i + BATCH), sentAt);
          saved += result?.saved ?? 0;
          for (const [kind, c] of Object.entries<ByKind[string]>(result?.by_kind ?? {})) {
            const t = byKind[kind] ??= { found: 0, saved: 0, dup: 0, old: 0, ignored: 0 };
            t.found += c.saved + c.dup + c.old + c.ignored; t.saved += c.saved; t.dup += c.dup; t.old += c.old; t.ignored += c.ignored;
          }
          for (const e of (result?.events ?? []) as ServerEvent[]) {
            if (e.kind === 'territory' || e.kind === 'turfwar' || e.kind === 'turf_won') {
              turf.push({ name: e.info.name, at: new Date(e.at * 1000).toISOString(), winner: e.info.winner, kind: e.kind });
            }
          }
          break;
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 429 || attempt >= 5) throw e;
          const wait = `Waiting for the rate limit (part ${i / BATCH + 1}/${parts})`;
          errors.push(wait);
          log('system', `Re-read whole file: ${wait.toLowerCase()}…`);
          await new Promise(r => setTimeout(r, 60_000));
        }
      }
    }
    await api('/member/log-cursor', { method: 'PUT', body: JSON.stringify(message.cursor) });
    cursorSaved = JSON.stringify(message.cursor);
    historyPending = false;
  } catch (e) {
    log('system', `Could not save the older lines (${(e as Error).message}) — they are read again next time you connect.`);
    errors.push((e as Error).message);
    set({ replaying: false, report: makeReport(true), reportOpen: true });
    return;
  }
  seedTurf(turf.filter(e => e.kind !== 'turf_won'));
  const found = Object.values(byKind).some(c => c.found);
  if (full || found || errors.length) set({ replaying: false, report: makeReport(false), reportOpen: full || saved > 0 || errors.length > 0 });
  else set({ replaying: false });  // nothing new: keep the last report
  if (full) {
    log('system', `Re-read whole file: ${message.lines.length.toLocaleString()} lines — ${count('scanner')} scanner trips, ${count('territory')} turf alerts, ${count('turfwar')} turf wars, ${count('kill')} kills; ${saved} new saved, rest already on record. Sits skipped (already counted).`);
    return;
  }
  if (!message.lines.length) return;
  const list = [[count('sit'), 'sit'], [count('scanner'), 'scanner trip'], [count('territory'), 'turf alert'], [count('turfwar'), 'turf war'], [count('kill'), 'kill']]
    .filter(([n]) => n).map(([n, label]) => `${n} ${label}${n === 1 ? '' : 's'}`);
  log('system', `Read ${message.lines.length.toLocaleString()} older lines${message.resumed ? ' since last time' : ''}: `
    + (list.length ? `${list.join(', ')} saved for the stats (not posted).` : 'nothing missed.'));
  if (count('sit')) loadMySits();
}

// ─────────── Console.log tailer ───────────

type FileHandle = { name: string; getFile(): Promise<File> };
type PickerWindow = Window & { showOpenFilePicker?: (opts: object) => Promise<FileHandle[]> };

export const canWatchFiles = () => typeof window !== 'undefined' && typeof (window as PickerWindow).showOpenFilePicker === 'function';

let worker: Worker | null = null;
let namesTimer: ReturnType<typeof setInterval> | null = null;

let handle: FileHandle | null = null;
let historyStart: { since: Partial<Cursor>; full: boolean } = { since: {}, full: false };

function onWorkerMessage(event: MessageEvent<TailMessage>) {
  const message = event.data;
  if (message.type === 'history') {
    cursor = message.cursor;
    replayHistory(message, historyStart.since, historyStart.full);
  } else if (message.type === 'lines') {
    cursor = message.cursor;
    queueLines(message.lines);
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
  historyStart = { since, full };
  loadGangNames();
  syncPayoutRound();
  await loadRules();  // if this fails every line is sent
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
  const saved = flushLines().then(saveCursor).finally(() => { if (cursor === last) cursor = null; });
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
    await api('/member/payout-round/set-amount', { method: 'POST', body: JSON.stringify({ amount, tax_rate: Math.round(clampTax(state.settings.taxRate)), share: state.settings.share }) });
    syncPayoutRound();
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
  pending = [];
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  stopWatching(false);
  for (const key of Object.keys(lastFired)) delete lastFired[key];
  rules = null;
  rulesVersion = '';
  trayNoticed = false;
  cursor = null;
  cursorSaved = '';
  historyPending = false;
  gangNames = new Set();
  state = { status: 'idle', statusText: 'Not connected', fileName: '', lines: 0, feed: [], last: {}, turf: [], sits: 0, replaying: false, report: null, reportOpen: false, settings: defaultSettings, round: emptyRound() };
}
