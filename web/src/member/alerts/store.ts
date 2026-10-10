import { useSyncExternalStore } from 'react';
import { ApiError, api } from '../../api';
import { AlertModule, FIGHT_WINDOW_MS, IgnoredPayment, Round, SIT_MARKER, clampTax, emptyRound, estimateTimes, roundNet, settleKind, taxCut } from './engine';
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
/** Per-person payout line: what the member is owed, what was paid, and where it stands. */
export type Payee = { name: string; member?: string; owed: number; paid: number; carry: number; collected: number; tax?: number; status: 'unpaid' | 'partial' | 'paid' | 'iou'; round?: number | null };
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
  names: string[];  // gang in-game names
  people: Record<string, { name: string; rank: string | null }>;  // Discord member per in-game name (casefolded, no tags)
  roster: { id: string; name: string; rank: string | null; game: string }[];  // every Discord member, for the manual match
  links: Record<string, string>;  // typed name (lowercase) -> roster id, set by hand, persisted, outlives rounds
  typed: string[];  // names given to !loground this session, newest first
  payee: string;  // selected member to pay, '' = none
  ledger: Record<string, Payee>;  // keyed by name.toLowerCase()
  mark: { round: number | null; ts: number };  // withdrawals at or before ts (of that round) belong to earlier payees; persisted
  sent: Record<string, string>;  // person (lowercase) -> 'busy' | paid|partial|iou | 'failed': last payment entry posted to the server
  assign: Record<string, string>;  // withdrawal key (ts:n) -> person it was moved to by hand, '' = unassigned, DELETED = removed; this round only
};

const STORAGE_KEY = 'po.alerts';
const LEDGER_KEY = 'po.alerts.ledger';
const MARK_KEY = 'po.alerts.mark';
const PAYEE_KEY = 'po.alerts.payee';
const ASSIGN_KEY = 'po.alerts.assign';
const LINKS_KEY = 'po.alerts.links';
/** assign value for a withdrawal the member deleted from the list. */
export const DELETED = '\u0000';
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

function loadSaved(): { settings: Settings; report: ImportReport | null; ledger: Record<string, Payee>; mark: AlertsState['mark']; payee: string; assign: AlertsState['assign']; links: AlertsState['links'] } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const s = { ...saved.settings };
    delete s.webhooks;  // from the first version; the server posts to Discord now
    let ledger: Record<string, Payee> = {};
    try {
      const l = JSON.parse(localStorage.getItem(LEDGER_KEY) || '{}');
      if (l && typeof l === 'object' && !Array.isArray(l)) ledger = Object.fromEntries(Object.entries<Payee>(l).filter(([, p]) => p && typeof p === 'object' && typeof p.owed === 'number' && typeof p.paid === 'number'));
    } catch { /* bad ledger: start empty, keep the settings */ }
    let mark: AlertsState['mark'] = { round: null, ts: 0 };
    try {
      const m = JSON.parse(localStorage.getItem(MARK_KEY) || 'null');
      if (m && typeof m.ts === 'number' && (m.round === null || typeof m.round === 'number')) mark = { round: m.round, ts: m.ts };
    } catch { /* bad mark: count everything */ }
    const payee = localStorage.getItem(PAYEE_KEY) || '';
    let assign: AlertsState['assign'] = {};
    try {
      const a = JSON.parse(localStorage.getItem(ASSIGN_KEY) || '{}');
      if (a && typeof a === 'object' && !Array.isArray(a)) assign = Object.fromEntries(Object.entries(a).filter(([, v]) => typeof v === 'string')) as AlertsState['assign'];
    } catch { /* bad assignments: back to automatic owners */ }
    let links: AlertsState['links'] = {};
    try {
      const l = JSON.parse(localStorage.getItem(LINKS_KEY) || '{}');
      if (l && typeof l === 'object' && !Array.isArray(l)) links = Object.fromEntries(Object.entries(l).filter(([, v]) => typeof v === 'string' && v)) as AlertsState['links'];
    } catch { /* bad links: none */ }
    return {
      settings: { ...defaultSettings, ...s, enabled: { ...defaultSettings.enabled, ...s.enabled } },
      report: JSON.parse(localStorage.getItem(REPORT_KEY) || 'null'),
      ledger,
      mark,
      payee,
      assign,
      links,
    };
  } catch {
    return { settings: defaultSettings, report: null, ledger: {}, mark: { round: null, ts: 0 }, payee: '', assign: {}, links: {} };
  }
}

let state: AlertsState = { status: 'idle', statusText: 'Not connected', fileName: '', lines: 0, feed: [], last: {}, turf: [], sits: 0, replaying: false, reportOpen: false, names: [], people: {}, roster: [], typed: [], sent: {}, round: emptyRound(), ...loadSaved() };
const listeners = new Set<() => void>();

function set(patch: Partial<AlertsState>) {
  state = { ...state, ...patch };
  if ('settings' in patch) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: state.settings })); } catch { /* private mode */ }
  }
  if ('ledger' in patch) {
    try { localStorage.setItem(LEDGER_KEY, JSON.stringify(state.ledger)); } catch { /* private mode */ }
  }
  if ('mark' in patch) {
    try { localStorage.setItem(MARK_KEY, JSON.stringify(state.mark)); } catch { /* private mode */ }
  }
  if ('assign' in patch) {
    try { localStorage.setItem(ASSIGN_KEY, JSON.stringify(state.assign)); } catch { /* private mode */ }
  }
  if ('links' in patch) {
    try { localStorage.setItem(LINKS_KEY, JSON.stringify(state.links)); } catch { /* private mode */ }
  }
  if ('payee' in patch) {
    try { localStorage.setItem(PAYEE_KEY, state.payee); } catch { /* private mode */ }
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
    const prev = state.round.id ?? seen.round;  // seen.round is persisted: after a reload state.round is still empty
    if (prev != null && (data?.id ?? null) !== prev) {  // closed here, elsewhere, or replaced
      const lost = Math.max(unpaidOnClose(), state.round.id == null ? seen.unpaid ?? 0 : 0);  // after a reload the round is empty: seen.unpaid has the unassigned + live money
      if (lost > 0) log('system', `Round changed elsewhere: $${lost.toLocaleString()} unpaid was dropped.`);
      clearRound((data?.id ?? null) as number | null);
    }
    set({ round: data?.id
      ? { id: data.id, withdrawals: data.withdrawals || [], payouts: data.payments || [], copiedAmount: data.copied_amount ?? null, tray_active, ignored: data.last_ignored_payment ?? null }
      : { ...emptyRound(), tray_active } });
    attributeLate(state.round);
    reconcileIgnored(data?.ignored_payments ?? (data?.last_ignored_payment ? [data.last_ignored_payment] : []));
    if (state.round.id) {
      seen = { round: state.round.id, keys: withdrawalKeys(state.round), unpaid: unpaidOnClose() };
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* private mode */ }
    }
  } catch { /* keep the last round */ }
}

// A payment the server could not match to the copied /give is matched here to whoever owes: any amount near enough settles it.
// The server keeps every unmatched payment of the round (a queue); one stays queued until its person has a line AND something owed.
const HANDLED_KEY = 'po.alerts.handled';
const parseHandled = (v: string | null): string[] => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch { return v ? [v] : []; } };
let handled: string[] = parseHandled((() => { try { return localStorage.getItem(HANDLED_KEY); } catch { return null; } })());
const setHandled = (next: string[]) => { handled = next.slice(-100); try { localStorage.setItem(HANDLED_KEY, JSON.stringify(handled)); } catch { /* private mode */ } };
// another tab marked the line: see its key so this tab does not post it again
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === HANDLED_KEY) handled = [...new Set([...handled, ...parseHandled(e.newValue)])]; });
const WAIT_MS = 10 * 60 * 1000;  // owed 0 this long after the payment: it really was already settled
function reconcileIgnored(list: IgnoredPayment[]) {
  let banner: IgnoredPayment | null = null;
  for (const ig of list) {
    const id = `${key(ig.name)}|${ig.amount}|${ig.ts ?? ''}`, k = key(ig.name);
    if (handled.includes(id)) continue;  // same line seen by the tray and the browser: counted once
    if (!state.ledger[k] && k !== key(state.payee)) { banner ??= ig; continue; }  // matches nobody: the banner stays
    if (state.sent[k] === 'busy') continue;  // one mark per person at a time; the next sync takes this one
    const owed = Math.floor(owedTo(ig.name));
    if (owed <= 0) {  // the withdrawals may not have synced yet: stay queued
      if (Date.now() - (ig.ts ?? 0) > WAIT_MS) { setHandled([...handled, id]); log('system', `Payment of $${ig.amount.toLocaleString()} to ${ig.name} seen: nothing owed, already settled.`); }
      continue;
    }
    setHandled([...handled, id]);
    const kind = settleKind(owed, ig.amount);
    void sendMark(kind, ig.name, ig.amount, true, ig.ts).then(ok => {
      if (!ok) { setHandled(handled.filter(x => x !== id)); return; }  // not posted: the next sync tries again
      log('system', kind === 'paid'
        ? `Payment of $${ig.amount.toLocaleString()} to ${ig.name} counted as PAID (owed $${owed.toLocaleString()})${ig.amount > owed ? `, overpaid $${(ig.amount - owed).toLocaleString()}` : ''}.`
        : `Payment of $${ig.amount.toLocaleString()} to ${ig.name} counted as PARTIAL, $${(owed - ig.amount).toLocaleString()} still owed.`);
    });
  }
  set({ round: { ...state.round, ignored: banner } });
}

// Withdrawals already counted, persisted so a late one after a reload is still told apart. Key = ts + occurrence among equal ts
// (not amount: a settle shrinks amounts but keeps ts).
const SEEN_KEY = 'po.alerts.seen';
let seen: { round: number | null; keys: string[]; unpaid?: number } = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null');
    if (s && (s.round === null || typeof s.round === 'number') && Array.isArray(s.keys)) return s;
  } catch { /* none */ }
  return { round: null, keys: [] };
})();
export function withdrawalKeys(r: Round) {
  const n: Record<number, number> = {};
  return r.withdrawals.map(w => `${w.ts}:${n[w.ts] = (n[w.ts] ?? 0) + 1}`);
}

// Who held the list up to `to` (switch time, ms), so a withdrawal that syncs after a switch still goes to its owner.
// ponytail: compares server withdrawal ts with the browser clock; a skewed clock misplaces a few
const WINDOWS_KEY = 'po.alerts.windows';
const windows: { name: string; to: number; round: number | null }[] = (() => {
  try {
    const w = JSON.parse(localStorage.getItem(WINDOWS_KEY) || '[]');
    return Array.isArray(w) ? w.filter(x => x && typeof x.name === 'string' && typeof x.to === 'number') : [];
  } catch { return []; }
})();
/** A withdrawal that is new but dated at or before the last switch belongs to whoever was selected then. */
function attributeLate(next: Round) {
  if (!next.id || seen.round !== next.id || state.mark.round !== next.id) return;
  const known = new Set(seen.keys), keys = withdrawalKeys(next);
  let ledger = state.ledger;
  next.withdrawals.forEach((w, i) => {
    if (w.ts > state.mark.ts || known.has(keys[i])) return;
    const owner = windows.find(x => x.round === next.id && w.ts <= x.to);
    if (!owner?.name) return;  // '' = was unassigned
    const cur = ledger[key(owner.name)], carry = cur && cur.round === next.id ? 0 : carryTo(owner.name);
    const p: Payee = cur && cur.round === next.id ? cur : { name: cur?.name ?? owner.name, member: cur?.member, tax: cur?.tax, owed: carry, paid: 0, carry, collected: 0, status: cur?.status === 'iou' ? 'iou' : 'unpaid', round: next.id };
    const c = p.collected || 0, tax = p.tax ?? state.settings.taxRate;
    const owed = p.owed + w.amount - (taxCut(c + w.amount, tax) - taxCut(c, tax));
    ledger = { ...ledger, [key(owner.name)]: { ...p, collected: c + w.amount, owed, status: statusOf(owed, p.paid, p.status) } };
  });
  if (ledger !== state.ledger) set({ ledger });
}

export async function loadGangNames() {
  try { const list: string[] = await api('/member/game-names'); gangNames = new Set(list.map(n => n.toLowerCase())); set({ names: list }); } catch { /* keep the last list */ }
  try {  // who owns each in-game name, to label a !loground target
    const roster = await api('/member/roster');
    if (Array.isArray(roster)) set({
      roster: roster.map(r => ({ id: String(r?.discord_id ?? r?.display_name ?? r?.username ?? ''), name: r?.display_name || r?.username || '', rank: r?.rank?.name ?? null, game: r?.game_name ? stripTags(r.game_name) : '' })).filter(r => r.id && r.name),
      people: Object.fromEntries(roster.filter(r => r?.game_name).map(r => [stripTags(r.game_name).toLowerCase(), { name: r.display_name || r.username || '', rank: r.rank?.name ?? null }])),
    });
  } catch { /* keep the last map */ }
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
      if (kind === 'payment') { log('system', `${text} — not recorded${info.reason ? ` (${info.reason})` : ''}.`); sync = true; }  // the synced round matches it to who is owed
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

export const stripTags = (s: string) => s.replace(/\s*\[[^\]]*\]/g, '').trim();
let myName = '';  // this member's own in-game name, casefolded, no tags
export const setMyGameName = (name: string) => { myName = stripTags(name).toLowerCase(); };
/** Browser-only shortcut: `!loground <name>` typed by THIS member (the payer) in game opens the target's line, any name, and selects it.
 *  The speaker is the viewer, not the target; other gang members typing it must not switch whom we are paying (logged, ignored). */
// The viewer's own chat name when me.game_name is unset: the first !loground speaker is taken as the viewer (persisted).
// ponytail: if someone else types first it is trusted as the viewer; set the in-game name to be strict.
const ALIAS_KEY = 'po.alerts.alias';
let myAlias = (() => { try { return localStorage.getItem(ALIAS_KEY) || ''; } catch { return ''; } })();
function pickFromChat(text: string) {
  // console.log only has Party Chat: `{yellow Party Chat |} Name: !loground X`; the chat display adds `12:17:23 PM - `
  const m = /^(?:\d{1,2}:\d{2}:\d{2}\s*[AP]M\s*-\s*)?(?:\{[^}]*\}\s*)?(.+?):\s*!loground(?:\s+(.*))?$/i.exec(text.trim());
  if (!m) return;
  const said = stripTags(m[1]), target = stripTags(m[2] ?? '');
  const speaker = said.toLowerCase();
  if (!myName && !myAlias) {
    myAlias = speaker;
    try { localStorage.setItem(ALIAS_KEY, myAlias); } catch { /* private mode */ }
    log('system', `!loground accepted from ${said}; set your in-game name to restrict`);
  } else if (speaker !== myName && speaker !== myAlias) {
    log('system', `!loground ${target || '(no name)'} ignored: said by ${said}, not by you (${[myName, myAlias].filter(Boolean).join(' / ')}).`);
    return;
  }
  if (!target) { log('system', '!loground without a name — usage: !loground <name>'); return; }
  const t = target.toLowerCase();
  const matched = !!state.people[t] || gangNames.has(t);
  log('system', `Round for ${target} started${matched ? '' : ' (UNMATCHED, no member has this in-game name)'}`);
  openPayee(target);
}

/** Live lines: drop what the server would ignore, then send in batches. */
export function queueLines(lines: string[]) {
  const at = nowSec();
  for (const text of lines) {
    pickFromChat(text);
    if (wanted(text)) pending.push({ at, text });
  }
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

const key = (name: string) => name.trim().toLowerCase();
const remaining = (p?: Payee) => p && p.status !== 'paid' ? p.owed - p.paid : 0;
const roundId = () => state.round.id ?? null;
const sameRound = (p?: Payee) => !!p && p.round === roundId();
const statusOf = (owed: number, paid: number, was: Payee['status']): Payee['status'] =>
  paid >= owed ? 'paid' : paid > 0 ? 'partial' : was === 'iou' ? 'iou' : 'unpaid';
/** Collected since the payee was selected: withdrawals newer than the mark. */
const live = (upTo = Infinity) => {
  const after = state.mark.round === roundId() ? state.mark.ts : 0;
  const ks = withdrawalKeys(state.round);  // hand-assigned records are on their person's line already
  return state.round.withdrawals.reduce((sum, x, i) => x.ts > after && x.ts <= upTo && !(ks[i] in state.assign) ? sum + x.amount : sum, 0);
};
const gross = (name: string, upTo = Infinity) => {
  const p = state.ledger[key(name)];
  return (sameRound(p) ? p!.collected || 0 : 0) + (key(name) === key(state.payee) ? live(upTo) : 0);
};
const netAt = (name: string, tax: number) => { const g = gross(name); return g - taxCut(g, tax); };
const net = (name: string) => netAt(name, state.ledger[key(name)]?.tax ?? state.settings.taxRate);
/** IOU left over from earlier rounds: stored on a current-round line, the open remainder of an older one. */
export const carryTo = (name: string) => { const p = state.ledger[key(name)]; return sameRound(p) ? p!.carry || 0 : remaining(p); };
/** Carry plus this person's collected share (after their tax), less what this round's line already paid. */
export function owedTo(name: string) {
  const p = state.ledger[key(name)];
  return Math.max(0, carryTo(name) + net(name) - (sameRound(p) ? p!.paid : 0));
}

/** Whose line a withdrawal sits on: the first switch at or after it, else the selected payee. */
export const ownerOf = (ts: number) => windows.find(x => x.round === roundId() && ts <= x.to)?.name ?? state.payee.trim();

/** Who a withdrawal counts for: where it was moved to by hand, else the automatic owner. '' = unassigned. */
export const ownerOfRecord = (k: string, ts: number) => k in state.assign ? state.assign[k] : ownerOf(ts);

/** Move one withdrawal to `to` ('' = unassigned, DELETED = drop it): its money (and tax) leaves the old person's line and lands on the new one. */
export function assignWithdrawal(k: string, to: string) {
  const w = state.round.withdrawals[withdrawalKeys(state.round).indexOf(k)];
  if (!w) return;
  const dest = to === DELETED ? to : to.trim(), from = ownerOfRecord(k, w.ts);
  if (key(from) === key(dest)) return;
  const ledger = { ...state.ledger };
  const liveImplicit = !(k in state.assign) && !!from && key(from) === key(state.payee) && w.ts > (state.mark.round === roundId() ? state.mark.ts : 0);
  const fl = from && from !== DELETED ? ledger[key(from)] : undefined;
  if (fl && !liveImplicit && sameRound(fl)) {  // it was frozen onto their line
    const c = fl.collected || 0, tax = fl.tax ?? state.settings.taxRate;
    const owed = Math.max(0, fl.owed - w.amount + taxCut(c, tax) - taxCut(Math.max(0, c - w.amount), tax)), paid = Math.min(fl.paid, owed);
    ledger[key(from)] = { ...fl, collected: Math.max(0, c - w.amount), owed, paid, status: statusOf(owed, paid, fl.status) };
  }
  if (dest && dest !== DELETED) {
    const cur = ledger[key(dest)], carry = carryTo(dest);
    const base: Payee = cur && sameRound(cur) ? cur : { name: cur?.name ?? dest, member: cur?.member, tax: cur?.tax, owed: carry, paid: 0, carry, collected: 0, status: cur?.status === 'iou' ? 'iou' : 'unpaid', round: roundId() };
    const c = base.collected || 0, tax = base.tax ?? state.settings.taxRate;
    const owed = base.owed + w.amount - taxCut(c + w.amount, tax) + taxCut(c, tax);
    ledger[key(dest)] = { ...base, collected: c + w.amount, owed, status: statusOf(owed, base.paid, base.status) };
  }
  set({ ledger, assign: { ...state.assign, [k]: dest } });
}

/** Money collected that Close round would throw away: unassigned records and lines not kept as IOU/partial. */
export function unpaidOnClose() {
  const ks = withdrawalKeys(state.round);
  let sum = state.round.withdrawals.reduce((s, w, i) => ownerOfRecord(ks[i], w.ts) === '' ? s + w.amount : s, 0);
  for (const p of Object.values(state.ledger)) if (p.status !== 'iou' && p.status !== 'partial') sum += owedTo(p.name);
  const pay = state.payee.trim();
  return pay && !state.ledger[key(pay)] ? sum + owedTo(pay) : sum;
}

/** New round (or none): drop this round's records, lines, windows and marks. Only IOU / partial balances carry, as IOU lines. Typed names stay. */
function clearRound(next: number | null) {
  const ledger: Record<string, Payee> = {};
  for (const p of Object.values(state.ledger)) {
    const left = owedTo(p.name);
    if ((p.status === 'iou' || p.status === 'partial') && left > 0) ledger[key(p.name)] = { name: p.name, member: p.member, tax: p.tax, owed: left, paid: 0, carry: left, collected: 0, status: 'iou', round: next };
  }
  windows.length = 0;
  seen = { round: null, keys: [] };
  try { localStorage.setItem(WINDOWS_KEY, '[]'); localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* private mode */ }
  set({ ledger, payee: '', mark: { round: null, ts: 0 }, assign: {} });
}

/** Close `name`'s window at `t` (only the mark moves with it, see freeze). */
function stamp(name: string, t: number) {
  windows.push({ name, to: t, round: roundId() });
  try { localStorage.setItem(WINDOWS_KEY, JSON.stringify(windows.slice(-200))); } catch { /* private mode */ }
}
/** Point `from`'s switch windows at `to` ('' = unassigned) so late records follow a rename or delete. */
function renameWindows(from: string, to: string) {
  for (const w of windows) if (key(w.name) === key(from)) w.name = to;
  try { localStorage.setItem(WINDOWS_KEY, JSON.stringify(windows.slice(-200))); } catch { /* private mode */ }
}
/** Leave a payee: freeze when money is live, else just window + mark so a late sync still goes to them (no empty $0 line). */
function leave(name: string) {
  if (live() > 0) freeze(name);
  else { const t = Date.now(); stamp(name, t); set({ mark: { round: roundId(), ts: t } }); }
}

/** Write the person's gross (frozen + live) onto their line and start counting from the end of the list. */
function freeze(name: string, status?: 'paid' | 'partial' | 'iou', amount = 0) {
  const cur = state.ledger[key(name)], same = sameRound(cur);
  const t = Date.now();  // the mark is log-time: later withdrawals (even ones that sync late with an earlier ts) are not counted here
  const carry = carryTo(name), collected = gross(name, t), tax = cur?.tax;
  const owed = carry + collected - taxCut(collected, tax ?? state.settings.taxRate), before = same ? cur!.paid : 0;
  const paid = status === 'paid' ? owed : status === 'partial' ? Math.min(owed, before + Math.max(0, amount)) : Math.min(before, owed);
  const was = status === 'iou' ? 'iou' : same ? cur!.status : 'unpaid';
  const isPayee = key(name) === key(state.payee);  // another person's line must not move the payee's window/mark
  if (isPayee) stamp(name, t);
  set({
    ledger: { ...state.ledger, [key(name)]: { name: cur?.name ?? name.trim(), member: cur?.member, tax, owed, paid, carry, collected, status: statusOf(owed, paid, was), round: roundId() } },
    ...(isPayee ? { mark: { round: roundId(), ts: t } } : {}),
  });
}

/** `picked`: chosen from the list (a longer name that merely starts with the old one is still a switch). */
export function selectPayee(payee: string, picked = false) {
  const prev = state.payee.trim(), next = key(payee);
  // leaving a name hands the collected money over; typing more of it (prev is a prefix of next) does not (and live() is 0 after a freeze)
  // (at $0 live, backspacing a name is not a switch either)
  if (prev && key(prev) !== next && (picked || !next.startsWith(key(prev))) && (picked || live() > 0 || !key(prev).startsWith(next))) leave(prev);
  if (!prev && next && live() > 0) { const t = Date.now(); stamp('', t); set({ mark: { round: roundId(), ts: t } }); }  // money that came before any payee stays unassigned
  set({ payee });
}

/** `!loground` target: remember the name for the picker, make sure it has a line, select it (freezes the previous payee). */
function openPayee(typed: string) {
  const line = state.ledger[key(typed)];
  const name = line?.name ?? typed;
  const prev = state.payee.trim();
  if (prev && key(prev) !== key(name)) leave(prev);  // explicit: selectPayee would treat a longer name as typing
  selectPayee(name);
  set({
    typed: [name, ...state.typed.filter(n => key(n) !== key(name))],
    ...(line ? {} : { ledger: { ...state.ledger, [key(name)]: { name, owed: 0, paid: 0, carry: 0, collected: 0, status: 'unpaid' as const, round: roundId() } } }),
  });
}

/** Settle the selected member's line: paid = all of it, partial = `amount` now, iou = nothing now (the rest carries over). */
export function markPayee(status: 'paid' | 'partial' | 'iou', amount = 0, who?: string) {
  const name = (who ?? state.payee).trim();
  if (name) freeze(name, status, amount);
}

/** Settle a person's line and post ONE payout entry (never retried: a repeat would double the Discord line). amount = what was paid now. */
export async function sendMark(kind: 'paid' | 'partial' | 'iou', name: string, typed = 0, exact = false, ignoredTs?: number) {
  const k = key(name);
  if (!k || state.sent[k] === 'busy') return false;
  const owed = Math.floor(owedTo(name));
  const amount = exact ? Math.floor(typed) : kind === 'partial' ? Math.min(Math.floor(typed), owed) : owed;  // exact = the real amount paid (tolerance match, may differ from owed); iou = still owed, paid = all of it
  const tax = Math.round(clampTax(state.ledger[k]?.tax ?? state.settings.taxRate));
  set({ sent: { ...state.sent, [k]: 'busy' } });
  try {
    await api('/member/payout-round/mark', { method: 'POST', body: JSON.stringify({ name: state.ledger[k]?.name ?? name.trim(), amount, kind, tax, ...(ignoredTs != null ? { ignored_ts: ignoredTs } : {}) }) });
    markPayee(kind, amount, name);  // ledger moves only once the server has it, so a retry posts the right amount
    set({ sent: { ...state.sent, [k]: kind } });
    syncPayoutRound();
    return true;
  } catch (e) {
    set({ sent: { ...state.sent, [k]: 'failed' } });
    log('system', `Could not record the ${kind} entry for ${name}: ${(e as Error).message}`);
    return false;
  }
}

/** Undo one recorded entry on the server (by id). */
export async function deleteMark(id: number) {
  try {
    await api(`/member/payout-round/mark/${id}`, { method: 'DELETE' });
    const e = state.round.payouts.find(p => p.id === id), k = e ? key(e.name) : '', cur = state.ledger[k];
    set({
      round: { ...state.round, payouts: state.round.payouts.filter(p => p.id !== id) },
      ...(e && cur && e.kind !== 'iou' && sameRound(cur) ? (() => {  // take the payment back off the line, same status rule as freeze
        const paid = Math.max(0, cur.paid - e.amount);
        return { ledger: { ...state.ledger, [k]: { ...cur, paid, status: statusOf(cur.owed, paid, cur.status === 'paid' ? 'unpaid' : cur.status) } } };
      })() : {}),
    });
  } catch (e) {
    log('system', `Could not delete the entry: ${(e as Error).message}`);
  }
}

/** Returns false when the rename would overwrite another member's line. */
export function editLedger(oldName: string, patch: { name?: string; owed?: number; tax?: number }) {
  const cur = state.ledger[key(oldName)] ?? { name: oldName.trim(), owed: 0, paid: 0, carry: 0, collected: 0, status: 'unpaid' as const, round: roundId() };
  const name = (patch.name ?? cur.name).trim() || cur.name;
  if (key(name) !== key(oldName) && state.ledger[key(name)]) return false;
  const next: Payee = { ...cur, name };
  if (patch.tax != null) next.tax = clampTax(patch.tax);
  if (patch.owed != null) {
    next.owed = Math.max(0, patch.owed);
    const c = cur.collected || 0;  // frozen share only: live money stays on top of the typed amount
    next.carry = next.owed - (c - taxCut(c, next.tax ?? state.settings.taxRate));
  } else if (patch.tax != null && sameRound(cur)) { const c = cur.collected || 0; next.owed = carryTo(oldName) + c - taxCut(c, next.tax!); }
  if (patch.owed != null || patch.tax != null) {
    next.paid = Math.min(cur.paid, next.owed);
    next.status = statusOf(next.owed, next.paid, cur.status);
  }
  const { [key(oldName)]: _, ...rest } = state.ledger;
  const renamed = name !== cur.name;
  if (renamed) renameWindows(oldName, name);
  set({
    ledger: { ...rest, [key(name)]: next },
    ...(renamed ? { assign: Object.fromEntries(Object.entries(state.assign).map(([k, v]) => [k, key(v) === key(oldName) ? name : v])) } : {}),
    ...(key(oldName) === key(state.payee) && renamed ? { payee: name } : {}),
  });
  return true;
}

/** Manual match: this typed name belongs to roster member `member` (id, '' = clear). Remembered in po.alerts.links for later rounds. */
export function matchMember(name: string, member: string) {
  const { [key(name)]: _, ...links } = state.links;
  const line = state.ledger[key(name)];
  set({ links: member ? { ...links, [key(name)]: member } : links, ...(line ? { ledger: { ...state.ledger, [key(name)]: { ...line, member: member || undefined } } } : {}) });
}
/** Roster id this name was matched to by hand, if any. */
export const memberOf = (name: string) => state.ledger[key(name)]?.member ?? state.links[key(name)];

export function deleteLedger(name: string) {
  const { [key(name)]: _, ...rest } = state.ledger;
  renameWindows(name, '');
  set({ ledger: rest, assign: Object.fromEntries(Object.entries(state.assign).map(([k, v]) => [k, key(v) === key(name) ? '' : v])) });  // their records go back to Unassigned
}

export async function copyGive(owed?: number, who?: string): Promise<string> {
  const amount = owed ?? roundNet(state.round, state.settings.taxRate);
  const command = `/give ${amount}`;
  const payee = (who ?? state.payee).trim();
  const active = state.payee.trim();
  if (active && key(active) !== key(payee) && live() > 0) freeze(active);  // settling for someone else shrinks withdrawals: keep the payee's live money
  if (payee) freeze(payee);  // before the payment settles the withdrawals
  const tax = state.ledger[key(payee)]?.tax ?? state.settings.taxRate;
  try {
    await api('/member/payout-round/set-amount', { method: 'POST', body: JSON.stringify({ amount, tax_rate: Math.round(clampTax(tax)), share: state.settings.share }) });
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
    clearRound(null);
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
  handled = [];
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
  windows.length = 0;
  seen = { round: null, keys: [] };
  myName = '';
  myAlias = '';
  state = { status: 'idle', statusText: 'Not connected', fileName: '', lines: 0, feed: [], last: {}, turf: [], sits: 0, replaying: false, report: null, reportOpen: false, names: [], people: {}, roster: [], links: {}, typed: [], sent: {}, payee: '', mark: { round: null, ts: 0 }, assign: {}, ledger: {}, settings: defaultSettings, round: emptyRound() };
}
