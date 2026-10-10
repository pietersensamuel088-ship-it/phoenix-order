// Pure logic for the Game Alerts page: payout round math, history time estimates and Discord payloads. Lines are parsed by the server.

export type AlertModule = 'scanner' | 'territory' | 'payouts';

/** Staff bind a key to `echo PO_SIT_TAKEN`: it only prints in their own console, so nobody else can fake it. */
export const SIT_MARKER = 'PO_SIT_TAKEN';
export const SIT_BIND = `bind F9 "echo ${SIT_MARKER}"`;

export const TERRITORIES = [
  'Car Park', 'Beach', 'Park', 'Industrial', 'Outlands', 'Suburbs', 'Neighbourhood', 'Main Street', 'Ocean', 'Outback', 'Town Square',
];

// ─────────── Payout round ───────────

export type Withdrawal = { ts: number; amount: number; src: 'printer' | 'bot' | 'vault' };
export type Payout = { id?: number; ts: number; name: string; amount: number; tax: number; kind?: 'paid' | 'partial' | 'iou' };
/** IOU entries are owed, not paid out. */
export const paidTotal = (payouts: Payout[]) => payouts.reduce((sum, p) => p.kind === 'iou' ? sum : sum + p.amount, 0);
export type IgnoredPayment = { name: string; amount: number; reason: 'no-copy' | 'mismatch'; expected: number | null; ts?: number };
/** A payment this far under what is owed is still a full payment: max(5% of owed, $1,000). */
export const payTolerance = (owed: number) => Math.max(Math.floor(owed * 0.05), 1000);
/** paid >= owed - tolerance settles the line (overpay too); anything lower is partial. */
export const settleKind = (owed: number, paid: number): 'paid' | 'partial' => paid >= owed - payTolerance(owed) ? 'paid' : 'partial';
export type Round = { id?: number | null; withdrawals: Withdrawal[]; payouts: Payout[]; copiedAmount: number | null; tray_active?: boolean; ignored?: IgnoredPayment | null };

export const emptyRound = (): Round => ({ withdrawals: [], payouts: [], copiedAmount: null });

export const clampTax = (rate: number) => rate > 0 ? Math.min(100, rate) : 0;
export const roundTotal = (round: Round) => round.withdrawals.reduce((sum, w) => sum + w.amount, 0);
export const taxCut = (total: number, rate: number) => Math.floor(total * clampTax(rate) / 100);
export const roundNet = (round: Round, rate: number) => roundTotal(round) - taxCut(roundTotal(round), rate);
export const giveCommand = (round: Round, rate: number) => `/give ${roundNet(round, rate)}`;

/** Coloured ```ansi block for pasting a round's payouts into a Discord channel. */
export function discordReport(payouts: Payout[]): string {
  if (!payouts.length) return '';
  const E = '\x1b';
  // One Paid block (paid+partial summed) and one IOU block per person; casefold + [tags] stripped + trimmed.
  // Name = latest typed spelling, tax = latest entry's. Backend game_alerts.payout_report mirrors this byte for byte.
  type Sum = { amount: number; tax: number; partial: boolean };
  const people = new Map<string, { name: string; paid?: Sum; iou?: Sum }>();
  for (const p of payouts) {
    const name = p.name.replace(/[`\x00-\x1f]/g, '');
    const key = name.replace(/\[[^\]]*\]/g, '').trim().toLowerCase() || name.trim().toLowerCase();
    const person = people.get(key) ?? { name };
    people.set(key, person);
    person.name = name;
    const slot = p.kind === 'iou' ? 'iou' : 'paid', cur = person[slot];
    if (cur) Object.assign(cur, { tax: p.tax, amount: cur.amount + p.amount, partial: cur.partial && p.kind === 'partial' });
    else person[slot] = { amount: p.amount, tax: p.tax, partial: p.kind === 'partial' };
  }
  const lines = [`${E}[33m💰 PAYOUT REPORT — ${people.size} ${people.size === 1 ? 'PLAYER' : 'PLAYERS'}${E}[0m`];
  for (const { name, paid, iou } of people.values()) for (const [s, isIou] of [[paid, false], [iou, true]] as const) {
    if (!s) continue;
    lines.push('',
      `${E}[37m👤 ${name}${E}[0m`,
      isIou ? `${E}[35m📝 IOU (owed, not paid): $${s.amount.toLocaleString('en-US')}${E}[0m`
        : `${E}[32m💵 ${s.partial ? 'Partial' : 'Paid'}: $${s.amount.toLocaleString('en-US')}${E}[0m`,
      `${E}[31m🏦 Tax: ${s.tax}%${E}[0m`,
    );
  }
  const total = paidTotal(payouts), iou = payouts.reduce((sum, p) => p.kind === 'iou' ? sum + p.amount : sum, 0);
  lines.push('', `${E}[36m${'─'.repeat(32)}${E}[0m`, `${E}[36m💰 TOTAL PAID: ${E}[33m$${total.toLocaleString('en-US')}${E}[0m`);
  if (iou) lines.push(`${E}[35m📝 TOTAL IOU: $${iou.toLocaleString('en-US')}${E}[0m`);
  return '```ansi\n' + lines.join('\n') + '\n```';
}

// ─────────── History: lines written while the page was not connected ───────────

/** Kills only count this long after a scanner trip or territory alert. */
export const FIGHT_WINDOW_MS = 5 * 60 * 1000;
// console.log has no timestamps. DarkRP prints a paycheck every pay interval, so paychecks are the clock:
// counting them back from the file's last change gives each old line a rough time.
// ponytail: fixed interval, and no pay while AFK makes old lines look newer; learn the interval from live lines if it matters.
export const PAYCHECK_SEC = 160;
const PAYCHECK_RX = /\[Paycheck\]/;

/** Estimated time (ms) of each line. `end` is when the last line was written, `start` the earliest it can be. */
export function estimateTimes(lines: string[], end: number, start?: number): number[] {
  if (!lines.length) return [];
  const pay = PAYCHECK_SEC * 1000;
  const paychecks = lines.flatMap((line, i) => PAYCHECK_RX.test(line) ? [i] : []);
  const anchors: [number, number][] = paychecks.map((i, j) => [i, end - (paychecks.length - j - 0.5) * pay]);
  anchors.unshift([0, start ?? (anchors.length ? anchors[0][1] - pay : end)]);
  anchors.push([lines.length - 1, end]);
  const times: number[] = [];
  let k = 0;
  for (let i = 0; i < lines.length; i++) {
    while (k < anchors.length - 2 && anchors[k + 1][0] < i) k++;
    const [ia, ta] = anchors[k], [ib, tb] = anchors[k + 1];
    const t = ib === ia ? tb : ta + (i - ia) / (ib - ia) * (tb - ta);
    times.push(Math.min(end, Math.max(start ?? -Infinity, t)));
  }
  return times;
}
