import { api } from '../../lib/api';
import { readStorage, writeJson, writeStorage } from '../../lib/storage';
import { IgnoredPayment, Round, clampTax, emptyRound, roundNet, settleKind, taxCut } from './engine';
import { DELETED, Payee, log, set, state } from './state';

// Payout round: the ledger of who is owed and paid, the withdrawals' owners and the sync with the server.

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
      writeJson(SEEN_KEY, seen);
    }
  } catch { /* keep the last round */ }
}

// A payment the server could not match to the copied /give is matched here to whoever owes: any amount near enough settles it.
// The server keeps every unmatched payment of the round (a queue); one stays queued until its person has a line AND something owed.
const HANDLED_KEY = 'po.alerts.handled';
const parseHandled = (v: string | null): string[] => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch { return v ? [v] : []; } };
let handled: string[] = parseHandled(readStorage(HANDLED_KEY));
const setHandled = (next: string[]) => { handled = next.slice(-100); writeJson(HANDLED_KEY, handled); };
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
const carryTo = (name: string) => { const p = state.ledger[key(name)]; return sameRound(p) ? p!.carry || 0 : remaining(p); };
/** Carry plus this person's collected share (after their tax), less what this round's line already paid. */
export function owedTo(name: string) {
  const p = state.ledger[key(name)];
  return Math.max(0, carryTo(name) + net(name) - (sameRound(p) ? p!.paid : 0));
}

/** Whose line a withdrawal sits on: the first switch at or after it, else the selected payee. */
const ownerOf = (ts: number) => windows.find(x => x.round === roundId() && ts <= x.to)?.name ?? state.payee.trim();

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
  writeStorage(WINDOWS_KEY, '[]'); writeJson(SEEN_KEY, seen);
  set({ ledger, payee: '', mark: { round: null, ts: 0 }, assign: {} });
}

/** Close `name`'s window at `t` (only the mark moves with it, see freeze). */
function stamp(name: string, t: number) {
  windows.push({ name, to: t, round: roundId() });
  writeJson(WINDOWS_KEY, windows.slice(-200));
}
/** Point `from`'s switch windows at `to` ('' = unassigned) so late records follow a rename or delete. */
function renameWindows(from: string, to: string) {
  for (const w of windows) if (key(w.name) === key(from)) w.name = to;
  writeJson(WINDOWS_KEY, windows.slice(-200));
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
export function openPayee(typed: string) {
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

/** Test helper: forget the persisted round bookkeeping. */
export function resetLedger() {
  handled = [];
  windows.length = 0;
  seen = { round: null, keys: [] };
}
