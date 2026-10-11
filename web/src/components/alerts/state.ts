import { useSyncExternalStore } from 'react';
import { writeJson, writeStorage } from '../../lib/storage';
import { AlertModule, FIGHT_WINDOW_MS, Round, emptyRound } from './engine';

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
export const RAID_WINDOW_MS = FIGHT_WINDOW_MS;

export const defaultSettings: Settings = {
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

export let state: AlertsState = { status: 'idle', statusText: 'Not connected', fileName: '', lines: 0, feed: [], last: {}, turf: [], sits: 0, replaying: false, reportOpen: false, names: [], people: {}, roster: [], typed: [], sent: {}, round: emptyRound(), ...loadSaved() };
const listeners = new Set<() => void>();

export function set(patch: Partial<AlertsState>) {
  state = { ...state, ...patch };
  if ('settings' in patch) {
    writeJson(STORAGE_KEY, { settings: state.settings });
  }
  if ('ledger' in patch) {
    writeJson(LEDGER_KEY, state.ledger);
  }
  if ('mark' in patch) {
    writeJson(MARK_KEY, state.mark);
  }
  if ('assign' in patch) {
    writeJson(ASSIGN_KEY, state.assign);
  }
  if ('links' in patch) {
    writeJson(LINKS_KEY, state.links);
  }
  if ('payee' in patch) {
    writeStorage(PAYEE_KEY, state.payee);
  }
  if ('report' in patch && state.report) {
    state = { ...state, report: { ...state.report, turf: state.report.turf.slice(-REPORT_TURF_MAX) } };
    writeJson(REPORT_KEY, state.report);
  }
  listeners.forEach(l => l());
}

export const getAlertsState = () => state;

export function useAlerts() {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => state);
}

let feedId = 0;
export function log(module: FeedItem['module'], text: string, muted = false) {
  const item = { id: ++feedId, ts: Date.now(), module, text, muted };
  const last = (module === 'scanner' || module === 'territory' || module === 'payouts') && !muted ? { ...state.last, [module]: item } : state.last;
  set({ feed: [item, ...state.feed].slice(0, 100), last });
}

export function updateSettings(patch: Partial<Settings>) {
  set({ settings: { ...state.settings, ...patch } });
}

export const nextFeedId = () => ++feedId;

/** Test helper: back to a clean, disconnected state. */
export function resetState() {
  state = { status: 'idle', statusText: 'Not connected', fileName: '', lines: 0, feed: [], last: {}, turf: [], sits: 0, replaying: false, report: null, reportOpen: false, names: [], people: {}, roster: [], links: {}, typed: [], sent: {}, payee: '', mark: { round: null, ts: 0 }, assign: {}, ledger: {}, settings: defaultSettings, round: emptyRound() };
}
