// Pure logic for the Game Alerts page: console.log line parsing, payout round math and Discord payloads.
// Patterns match the Garry's Mod DarkRP console lines the server prints.

export type AlertModule = 'scanner' | 'territory' | 'payouts';

export type LineEvent =
  | { kind: 'scanner'; num: string; who: string; job: string }
  | { kind: 'territory'; name: string }
  | { kind: 'withdrawal'; amount: number; src: 'printer' | 'bot' }
  | { kind: 'payment'; name: string; amount: number; tip: boolean }
  | { kind: 'kill'; killer: string; victim: string; weapon: string }
  | { kind: 'sit' };

/** Staff bind a key to `echo PO_SIT_TAKEN`: it only prints in their own console, so nobody else can fake it. */
export const SIT_MARKER = 'PO_SIT_TAKEN';
export const SIT_BIND = `bind F9 "echo ${SIT_MARKER}"`;

const SCANNER_RX = /Scanner (\d+) was tripped by (.+?) \((.+?)\)\.?/;
const TERRITORY_RX = /Your gang territory (.+?) is being captured!/;
const PRINTER_RX = /\[Printer\]\s*You withdrew \$(\d+(?:,\d{3})*(?:\.\d+)?)/;
const BOT_RX = /\[DarkRP\]\s*\+(\d[\d,]*(?:\.\d+)?)\$/;
const PAYMENT_RX = /\[DarkRP\]\s*You gave\s+(.+?)\s+\$(\d[\d,]*(?:\.\d+)?)/;
const TIP_RX = /\[DarkRP\]\s*You have donated \$(\d[\d,]*(?:\.\d+)?)\s+to\s+(.+)/;
// Garry's Mod prints every kill on the server like this; a leading ^N is a console colour code.
const KILL_RX = /^(?:\^\d)?(.+) killed (.+) using (\S+)$/;

export const TERRITORIES = [
  'Car Park', 'Beach', 'Park', 'Industrial', 'Outlands', 'Suburbs', 'Neighbourhood', 'Main Street', 'Ocean', 'Outback',
];

const money = (text: string) => Math.floor(parseFloat(text.replace(/,/g, '')));

export function parseLine(line: string): LineEvent | null {
  if (line.trim() === SIT_MARKER) return { kind: 'sit' };
  let m = line.match(SCANNER_RX);
  if (m) return { kind: 'scanner', num: m[1].trim(), who: m[2].trim() || '(unknown)', job: m[3].trim() };
  m = line.match(TERRITORY_RX);
  if (m) return { kind: 'territory', name: m[1].trim() || '(unknown)' };
  m = line.match(PRINTER_RX);
  if (m) return money(m[1]) > 0 ? { kind: 'withdrawal', amount: money(m[1]), src: 'printer' } : null;
  m = line.match(BOT_RX);
  if (m) return money(m[1]) > 0 ? { kind: 'withdrawal', amount: money(m[1]), src: 'bot' } : null;
  m = line.match(PAYMENT_RX);
  if (m) return money(m[2]) > 0 ? { kind: 'payment', name: m[1].trim(), amount: money(m[2]), tip: false } : null;
  m = line.match(TIP_RX);
  if (m) return money(m[1]) > 0 ? { kind: 'payment', name: m[2].replace(/!+$/, '').trim(), amount: money(m[1]), tip: true } : null;
  m = line.trim().match(KILL_RX);
  if (m) return { kind: 'kill', killer: m[1].trim(), victim: m[2].trim(), weapon: m[3] };
  return null;
}

// ─────────── Payout round ───────────

export type Withdrawal = { ts: number; amount: number; src: 'printer' | 'bot' };
export type Payout = { ts: number; name: string; amount: number; tax: number };
export type Round = { withdrawals: Withdrawal[]; payouts: Payout[]; copiedAmount: number | null };

export const emptyRound = (): Round => ({ withdrawals: [], payouts: [], copiedAmount: null });

export const clampTax = (rate: number) => rate > 0 ? Math.min(100, rate) : 0;
export const roundTotal = (round: Round) => round.withdrawals.reduce((sum, w) => sum + w.amount, 0);
export const taxCut = (total: number, rate: number) => Math.floor(total * clampTax(rate) / 100);
export const roundNet = (round: Round, rate: number) => roundTotal(round) - taxCut(roundTotal(round), rate);
export const giveCommand = (round: Round, rate: number) => `/give ${roundNet(round, rate)}`;

/**
 * A payment only counts when it matches the /give amount the member copied, so random transfers are ignored.
 * A recorded payment closes that player's collection: withdrawals and the copied amount reset.
 */
export function applyPayment(round: Round, name: string, amount: number, rate: number, ts = Date.now()):
  { round: Round; result: 'recorded' | 'no-copy' | 'mismatch' } {
  if (!round.copiedAmount) return { round, result: 'no-copy' };
  if (amount !== round.copiedAmount) return { round, result: 'mismatch' };
  const payouts = [...round.payouts, { ts, name, amount, tax: clampTax(rate) }].slice(-500);
  return { round: { withdrawals: [], payouts, copiedAmount: null }, result: 'recorded' };
}

/** Coloured ```ansi block for pasting a round's payouts into a Discord channel. */
export function discordReport(payouts: Payout[]): string {
  if (!payouts.length) return '';
  const E = '\x1b';
  const lines = [`${E}[33m💰 PAYOUT REPORT — ${payouts.length} ${payouts.length === 1 ? 'PLAYER' : 'PLAYERS'}${E}[0m`, ''];
  payouts.forEach((p, i) => {
    if (i) lines.push('');
    lines.push(
      `${E}[37m👤 ${p.name}${E}[0m`,
      `${E}[32m💵 Payout: $${p.amount.toLocaleString()}${E}[0m`,
      `${E}[31m🏦 Tax: ${p.tax}%${E}[0m`,
    );
  });
  const total = payouts.reduce((sum, p) => sum + p.amount, 0);
  lines.push('', `${E}[36m${'─'.repeat(32)}${E}[0m`, `${E}[36m💰 TOTAL PAID: ${E}[33m$${total.toLocaleString()}${E}[0m`);
  return '```ansi\n' + lines.join('\n') + '\n```';
}

// ─────────── Shared reports ───────────

/** Body for POST /member/game-alerts. The server merges reports of the same event from different members. */
export function reportBody(ev: LineEvent, tax = 0) {
  switch (ev.kind) {
    case 'scanner': return { kind: 'scanner', num: ev.num, who: ev.who, job: ev.job };
    case 'territory': return { kind: 'territory', name: ev.name };
    case 'payment': return { kind: 'payout', name: ev.name, amount: ev.amount, tax, tip: ev.tip };
    default: return null;
  }
}
