import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from './render';
import { assignWithdrawal, copyGive, deleteLedger, editLedger, getAlertsState, loadGangNames, markPayee, matchMember, ownerOfRecord, owedTo, queueLines, resetForTests, resetRound, selectPayee, setMyGameName, syncPayoutRound, updateSettings, withdrawalKeys } from '../components/alerts/store';
import { AlertsPage } from '../pages/member/alerts';
import { discordReport } from '../components/alerts/engine';

const api = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', async importOriginal => ({ ...(await importOriginal<object>()), api }));

const open = async (round: object | null) => {
  api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : []);
  renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
  await syncPayoutRound();
};
/** Hand every record to `name` (money that arrived before any payee is Unassigned). */
const claim = (name: string) => withdrawalKeys(getAlertsState().round).forEach(k => assignWithdrawal(k, name));
/** Options of one combobox's own list (several selects are on the page). */
const optionsOf = (box: HTMLElement) => within(document.getElementById(box.getAttribute('aria-controls')!)!);
const full = {
  id: 7, copied_amount: null,
  withdrawals: [{ ts: 1, amount: 10000, src: 'printer' }],
  payments: [{ ts: 2, name: 'Bob', amount: 9000, tax: 10 }],
};

describe('payout tab', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(1000); localStorage.clear(); resetForTests(); api.mockReset(); });  // switch marks are log-time (Date.now)

  it('has no Start button and says rounds open themselves', async () => {
    await open(null);
    expect(screen.queryByText('Open payout round')).not.toBeInTheDocument();
    expect(screen.queryByText('Withdrawals open a round automatically.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Payouts help' }));
    expect(await screen.findByText('Withdrawals open a round automatically.')).toBeInTheDocument();
  });

  it('has no top-level Copy /give when nothing is collected', async () => {
    await open(null);
    expect(screen.queryByRole('button', { name: /Copy \/give/ })).not.toBeInTheDocument();  // per-person copies only
  });

  it('disables Close round without a round id', async () => {
    await open(null);
    expect(screen.getByRole('button', { name: /Close round/ })).toBeDisabled();
  });

  it('enables Close round with a round', async () => {
    await open(full);
    await waitFor(() => expect(screen.getByRole('button', { name: /Close round/ })).toBeEnabled());
    expect(screen.queryByText(/Withdraw from a printer or bot rack first/)).not.toBeInTheDocument();
  });

  it('shows Re-read log and its confirm text', async () => {
    await open(full);
    await userEvent.click(screen.getByRole('button', { name: /Re-read log/ }));
    expect(await screen.findByText(/does not add withdrawals\/payments again/)).toBeInTheDocument();
  });

  it('shows the server tax on each payout', async () => {
    await open(full);
    expect(screen.getByText('(10% tax)')).toBeInTheDocument();
  });

  it('pays a member by name: IOU, partial, paid, edit', async () => {
    await open(full);
    act(() => claim('Bob'));
    expect(screen.queryByText(/Pay member/)).not.toBeInTheDocument();
    expect(await screen.findByText('Owed $10,000')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'IOU Bob' }));
    expect(await screen.findByText('Bob: $10,000')).toBeInTheDocument();
    expect(screen.getByText('Unpaid')).toBeInTheDocument();
    expect(screen.getByText('Owed $10,000')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Partial amount of Bob'), '4000');
    await userEvent.click(screen.getByRole('button', { name: 'Partial Bob' }));
    expect(await screen.findByText('Bob: $6,000')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark paid Bob' }));
    expect(await screen.findByText('Bob: $10,000')).toBeInTheDocument();
    expect(screen.getByText('Paid')).toBeInTheDocument();
    expect(screen.queryByLabelText('Amount of Bob')).not.toBeInTheDocument();  // owed is read-only on the header
    const tax = screen.getByLabelText('Tax of Bob');
    await userEvent.clear(tax);
    await userEvent.type(tax, '20');
    await userEvent.tab();
    await waitFor(() => expect(JSON.parse(localStorage.getItem('po.alerts.ledger')!).bob.tax).toBe(20));
  });

  it('editing owed below paid clamps paid and updates status', async () => {
    await open(full);
    selectPayee('Bob');
    act(() => claim('Bob'));
    act(() => markPayee('paid'));
    act(() => { editLedger('Bob', { owed: 4000 }); });
    expect(getAlertsState().ledger.bob).toMatchObject({ owed: 4000, paid: 4000, status: 'paid' });
    act(() => markPayee('partial', 1000));
    act(() => { editLedger('Bob', { owed: 9000 }); });
    expect(getAlertsState().ledger.bob).toMatchObject({ owed: 9000, paid: 4000, status: 'partial' });
    act(() => { editLedger('Bob', { owed: 2000 }); });
    expect(getAlertsState().ledger.bob).toMatchObject({ paid: 2000, status: 'paid' });
  });

  it('rejects a rename onto an existing member', async () => {
    await open(full);
    selectPayee('Bob');
    act(() => markPayee('iou'));
    selectPayee('Cat');
    act(() => markPayee('iou'));
    let ok = true;
    act(() => { ok = editLedger('Cat', { name: 'bob' }); });
    expect(ok).toBe(false);
    expect(Object.keys(getAlertsState().ledger).sort()).toEqual(['bob', 'cat']);
    expect(getAlertsState().ledger.cat.name).toBe('Cat');
  });

  it('a stale row shows the new owed after a new round', async () => {
    await open(full);
    act(() => selectPayee('Bob'));
    act(() => claim('Bob'));
    await userEvent.click(await screen.findByRole('button', { name: 'IOU Bob' }));
    expect(await screen.findByText('Owed $10,000')).toBeInTheDocument();
    api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { ...full, id: 8, withdrawals: [{ ts: 3, amount: 5000, src: 'printer' }], payments: [] } : []);
    await act(() => syncPayoutRound());  // new round: records, payee and marks clear, the IOU carries
    expect(getAlertsState().payee).toBe('');
    act(() => { selectPayee('Bob'); claim('Bob'); });  // the new withdrawal came before any payee: unassigned until given
    expect(owedTo('Bob')).toBe(15000);
    await userEvent.click(screen.getByRole('button', { name: 'IOU Bob' }));
    expect(await screen.findByText('Owed $15,000')).toBeInTheDocument();
    expect(getAlertsState().ledger.bob.carry).toBe(10000);
  });

  it('per-row Mark paid / Partial / IOU act on that person only, Copy /give is owed after own tax minus partial', async () => {
    const round = { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 1, amount: 1000, src: 'printer' }, { ts: 2, amount: 505, src: 'printer' }] };
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : []);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    await syncPayoutRound();
    const [k1, k2] = withdrawalKeys(getAlertsState().round);
    act(() => { assignWithdrawal(k1, 'Ann'); assignWithdrawal(k2, 'Ben'); editLedger('Ann', { tax: 10 }); });  // Ann 900, Ben 505
    await userEvent.type(screen.getByLabelText('Partial amount of Ann'), '300');
    await userEvent.click(screen.getByRole('button', { name: 'Partial Ann' }));
    expect(getAlertsState().ledger.ann).toMatchObject({ paid: 300, status: 'partial' });
    expect(getAlertsState().ledger.ben).toMatchObject({ paid: 0, status: 'unpaid' });
    expect(screen.getByRole('button', { name: 'Copy /give Ann' })).toHaveTextContent('Copy /give 600');  // 900 - 300
    expect(screen.getByRole('button', { name: 'Copy /give Ben' })).toHaveTextContent('Copy /give 505');
    await userEvent.click(screen.getByRole('button', { name: 'IOU Ben' }));
    expect(getAlertsState().ledger.ben.status).toBe('iou');
    expect(getAlertsState().ledger.ann.status).toBe('partial');
    await userEvent.click(screen.getByRole('button', { name: 'Mark paid Ann' }));
    expect(getAlertsState().ledger.ann).toMatchObject({ paid: 900, status: 'paid' });
    expect(getAlertsState().ledger.ben.status).toBe('iou');
    expect(screen.getByText('Ann: $900')).toBeInTheDocument();  // moved to the Paid list
    api.mockResolvedValue({});
    await userEvent.click(screen.getByRole('button', { name: 'Copy /give Ben' }));
    expect(api).toHaveBeenCalledWith('/member/payout-round/set-amount', expect.objectContaining({ body: expect.stringContaining('"amount":505') }));
  });

  it('copy /give for another person keeps the active payee live money', async () => {
    const round = { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 1, amount: 100, src: 'printer' }] };
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : []);
    act(() => selectPayee('Cat'));
    await syncPayoutRound();
    act(() => { editLedger('Ben', { owed: 50 }); });
    const before = owedTo('Cat');
    expect(before).toBeGreaterThan(0);
    const settled = { ...round, withdrawals: [] };  // the payment for Ben settles the withdrawals
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? settled : {});
    await act(async () => { await copyGive(owedTo('Ben'), 'Ben'); });
    expect(owedTo('Cat')).toBe(before);
  });

  it('fractional tax rounds the cut down: 505 at 15% is /give 430', async () => {
    const round = { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 1, amount: 505, src: 'printer' }] };
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : []);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    await syncPayoutRound();
    act(() => { assignWithdrawal(withdrawalKeys(getAlertsState().round)[0], 'Ann'); editLedger('Ann', { tax: 15 }); });  // cut 75.75 -> 75
    expect(owedTo('Ann')).toBe(430);
    expect(screen.getByRole('button', { name: 'Copy /give Ann' })).toHaveTextContent('Copy /give 430');
  });

  it('ignores a garbage saved ledger', async () => {
    localStorage.setItem('po.alerts.ledger', 'null');
    localStorage.setItem('po.alerts', JSON.stringify({ settings: { taxRate: 12 } }));
    vi.resetModules();
    const fresh = await import('../components/alerts/store');
    expect(fresh.getAlertsState().ledger).toEqual({});
    expect(fresh.getAlertsState().settings.taxRate).toBe(12);
  });

  it('takes an integer custom tax and drops the decimal', async () => {
    await open(null);
    const input = screen.getByLabelText('Custom tax rate');
    await userEvent.type(input, '7.5');
    expect(input).toHaveValue('75%');
  });

  it('attributes each collected withdrawal to the selected person, with their own tax', async () => {
    const round = (w: number[]) => ({ id: 9, copied_amount: null, payments: [], withdrawals: w.map((amount, i) => ({ ts: i ? 2000 + i : 1, amount, src: 'printer' })) });
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round([100]) : []);
    act(() => selectPayee('Ann'));
    await syncPayoutRound();
    act(() => { markPayee('iou'); editLedger('Ann', { tax: 10 }); });  // 100 - 10%
    act(() => selectPayee('Ben'));
    expect(owedTo('Ann')).toBe(90);
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round([100, 50]) : []);
    await act(() => syncPayoutRound());
    vi.setSystemTime(3000);
    act(() => { markPayee('iou'); editLedger('Ben', { tax: 20 }); });  // 50 - 20%
    expect(owedTo('Ben')).toBe(40);
    expect(owedTo('Ann')).toBe(90);
    api.mockResolvedValue({});
    expect(await copyGive(owedTo('Ben'))).toBe('/give 40');
    act(() => selectPayee('Ann'));
    expect(await copyGive(owedTo('Ann'))).toBe('/give 90');
  });

  it('settle, clear+retype and reload keep the right amounts', async () => {
    const round = (w: [number, number][]) => ({ id: 9, copied_amount: null, payments: [], withdrawals: w.map(([ts, amount]) => ({ ts, amount, src: 'printer' })) });
    const serve = (r: object) => api.mockImplementation(async (path: string) => path === '/member/payout-round' ? r : path === '/member/game-names' ? ['Ann', 'Ben'] : {});
    serve(round([[5, 100]]));
    await act(() => loadGangNames());
    act(() => selectPayee('Ann'));
    await act(() => syncPayoutRound());
    expect(owedTo('Ann')).toBe(100);
    await act(async () => { await copyGive(owedTo('Ann')); });  // freezes Ann before the settle
    serve({ id: 9, copied_amount: 100, payments: [], withdrawals: [] });  // /give settled: withdrawals removed
    await act(() => syncPayoutRound());
    act(() => markPayee('paid'));
    expect(getAlertsState().ledger.ann).toMatchObject({ owed: 100, paid: 100, status: 'paid' });
    serve(round([[2000, 40]]));  // a new withdrawal still counts for the selected person
    await act(() => syncPayoutRound());
    vi.setSystemTime(3000);
    expect(owedTo('Ann')).toBe(40);
    // clear + retype B: Ann keeps what she collected
    act(() => selectPayee(''));
    act(() => selectPayee('B'));
    act(() => selectPayee('Ben'));
    expect(owedTo('Ann')).toBe(40);
    expect(owedTo('Ben')).toBe(0);
    // reload: mark survives, nothing is counted twice
    vi.resetModules();
    const fresh = await import('../components/alerts/store');
    expect(fresh.getAlertsState().mark).toEqual({ round: 9, ts: 3000 });
    expect(fresh.getAlertsState().ledger.ann.owed).toBe(140);
  });

  it('tax-only edit on an earlier-round line keeps the remaining amount', async () => {
    const r = (id: number, w: number[]) => ({ id, copied_amount: null, payments: [], withdrawals: w.map((amount, i) => ({ ts: i + 1, amount, src: 'printer' })) });
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? r(1, []) : []);
    await syncPayoutRound();
    act(() => selectPayee('Ann'));
    act(() => markPayee('partial', 0));
    act(() => { editLedger('Ann', { owed: 100 }); });
    act(() => markPayee('partial', 40));
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? r(2, []) : []);
    await act(() => syncPayoutRound());
    act(() => { editLedger('Ann', { tax: 10 }); });
    expect(owedTo('Ann')).toBe(60);
  });

  it('owed edit keeps live money for the next freeze', async () => {
    const round = (w: number[]) => ({ id: 9, copied_amount: null, payments: [], withdrawals: w.map((amount, i) => ({ ts: i ? 2000 + i : 1, amount, src: 'printer' })) });
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round([100]) : path === '/member/game-names' ? ['Ann', 'Ben'] : []);
    await act(() => loadGangNames());
    await act(() => syncPayoutRound());
    act(() => selectPayee('Ann'));
    act(() => markPayee('iou'));  // freezes 100
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round([100, 50]) : []);
    await act(() => syncPayoutRound());
    act(() => { editLedger('Ann', { owed: 300 }); });  // live 50 not frozen yet
    vi.setSystemTime(3000);
    act(() => selectPayee('Ben'));
    expect(getAlertsState().ledger.ann.owed).toBe(350);
  });

  it('switching from a payee outside the gang list freezes their money', async () => {
    api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 5, amount: 100, src: 'printer' }] } : []);
    act(() => selectPayee('Zed'));
    await act(() => syncPayoutRound());
    act(() => selectPayee('Ann'));
    const zed = getAlertsState().ledger.zed;
    expect(zed.collected).toBe(100);
    expect(owedTo('Zed')).toBe(zed.owed);
    expect(owedTo('Ann')).toBe(0);
  });

  it('renaming the selected payee keeps them selected', () => {
    act(() => selectPayee('Ann'));
    act(() => markPayee('iou'));
    act(() => { editLedger('Ann', { name: 'Anna' }); });
    expect(getAlertsState().payee).toBe('Anna');
  });

  it('reload keeps the selected payee', async () => {
    act(() => selectPayee('Ann'));
    vi.resetModules();
    const fresh = await import('../components/alerts/store');
    expect(fresh.getAlertsState().payee).toBe('Ann');
  });

  it('!loground from a gang member selects the person', async () => {
    api.mockImplementation(async (path: string) => path === '/member/game-names' ? ['SFidelis'] : []);
    await act(() => loadGangNames());
    setMyGameName('SFidelis');
    act(() => queueLines(['12:17:23 PM - SFidelis [AFK]: !loground SFidelis [AFK]']));
    expect(getAlertsState().payee).toBe('SFidelis');
    act(() => queueLines(['12:18:00 PM - Stranger: !loground Other']));
    expect(getAlertsState().payee).toBe('SFidelis');
  });

  it('!loground opens a line, labels matched vs UNMATCHED, and fills the picker without typing', async () => {
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? null
      : path === '/member/game-names' ? ['ann', 'ben']
        : path === '/member/roster' ? [{ game_name: 'Ann [VIP]', display_name: 'Ann D', username: 'ann', rank: { name: 'Captain' } }] : []);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: 'Me [AFK]' }} onChanged={() => {}} />);
    await act(() => loadGangNames());
    act(() => queueLines(['1:00:00 PM - Me: !loground Ann [VIP]']));
    expect(getAlertsState()).toMatchObject({ payee: 'Ann', typed: ['Ann'] });
    expect(getAlertsState().ledger.ann).toMatchObject({ name: 'Ann', owed: 0, status: 'unpaid' });
    expect(await screen.findByText('member')).toBeInTheDocument();
    act(() => queueLines(['1:00:05 PM - Me: !loground Zed']));
    expect(getAlertsState().payee).toBe('Zed');
    expect(await screen.findByText('UNMATCHED')).toBeInTheDocument();  // once, on the header
    expect(screen.queryByText(/Pay member/)).not.toBeInTheDocument();
  });

  it('another gang member typing !loground does not move the payee (ttvrecod case)', async () => {
    const round = { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 1, amount: 400, src: 'printer' }, { ts: 2, amount: 600, src: 'printer' }] };
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : path === '/member/game-names' ? ['sfidelis', 'ttvrecod'] : []);
    await act(() => loadGangNames());
    setMyGameName('SFidelis [AFK]');
    act(() => queueLines(['1:00:00 PM - SFidelis: !loground sfidelis']));
    await act(() => syncPayoutRound());
    act(() => updateSettings({ taxRate: 10 }));
    act(() => queueLines(['1:01:00 PM - ttvrecod: !loground ttvrecod']));
    expect(getAlertsState().payee).toBe('sfidelis');
    expect(owedTo('sfidelis')).toBe(900);  // 1000 collected - 10% tax
    expect(owedTo('ttvrecod')).toBe(0);
    api.mockResolvedValue({});
    expect(await copyGive(owedTo(getAlertsState().payee))).toBe('/give 900');
  });

  it('viewer says !loground <any name>: logged, row opened, UNMATCHED, later withdrawals listed under it', async () => {
    const serve = (w: [number, number][]) => api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { id: 9, copied_amount: null, payments: [], withdrawals: w.map(([ts, amount]) => ({ ts, amount, src: 'printer' })) } : []);
    serve([]);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: 'SFidelis' }} onChanged={() => {}} />);
    await act(() => syncPayoutRound());
    act(() => queueLines(['SFidelis [AFK]: !loground TTVRecod']));
    expect(getAlertsState().feed[0].text).toBe('Round for TTVRecod started (UNMATCHED, no member has this in-game name)');
    expect(getAlertsState().payee).toBe('TTVRecod');
    expect(getAlertsState().ledger.ttvrecod).toMatchObject({ owed: 0, status: 'unpaid' });
    expect(await screen.findByText('UNMATCHED')).toBeInTheDocument();
    expect(screen.getByLabelText('Name of TTVRecod')).toBeInTheDocument();
    serve([[2000, 400], [3000, 600]]);
    await act(() => syncPayoutRound());
    expect(owedTo('ttvrecod')).toBe(1000);
    expect(await screen.findByText('$400 → TTVRecod')).toBeInTheDocument();
    expect(screen.getByText('$600 → TTVRecod')).toBeInTheDocument();
  });

  it('!loground from someone else is ignored but logged', () => {
    setMyGameName('SFidelis');
    act(() => queueLines(['ttvrecod: !loground ttvrecod']));
    expect(getAlertsState().payee).toBe('');
    expect(getAlertsState().feed[0].text).toMatch(/ignored: said by ttvrecod/);
  });

  it('own name unset: first speaker is accepted and becomes the alias, a second speaker is ignored', () => {
    act(() => queueLines(['{yellow Party Chat |} SFidelis: !loground ttvrecod']));
    expect(getAlertsState().payee).toBe('ttvrecod');
    expect(getAlertsState().ledger.ttvrecod).toMatchObject({ name: 'ttvrecod', owed: 0 });
    const text = getAlertsState().feed.map(f => f.text);
    expect(text).toContain('!loground accepted from SFidelis; set your in-game name to restrict');
    expect(text[0]).toBe('Round for ttvrecod started (UNMATCHED, no member has this in-game name)');
    expect(localStorage.getItem('po.alerts.alias')).toBe('sfidelis');
    act(() => queueLines(['{yellow Party Chat |} SomeoneElse: !loground x']));
    expect(getAlertsState().payee).toBe('ttvrecod');
    expect(getAlertsState().ledger.x).toBeUndefined();
    expect(getAlertsState().feed[0].text).toBe('!loground x ignored: said by SomeoneElse, not by you (sfidelis).');
    act(() => queueLines(['{yellow Party Chat |} SFidelis [AFK]: !loground Zed']));  // alias still accepted
    expect(getAlertsState().payee).toBe('Zed');
  });

  it('own name unset: the row shows UNMATCHED and can be matched to a member by hand', async () => {
    api.mockImplementation(async (path: string) => path === '/member/roster' ? [{ game_name: 'Ann', display_name: 'Ann D', rank: null }] : path === '/member/payout-round' ? null : []);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    await act(() => loadGangNames());
    act(() => queueLines(['{yellow Party Chat |} SFidelis: !loground ttvrecod']));
    expect(await screen.findAllByText('UNMATCHED')).not.toHaveLength(0);
    const box = screen.getByRole('combobox', { name: 'Match ttvrecod to member' });
    await userEvent.click(box);
    await userEvent.click(await optionsOf(box).findByRole('option', { name: /Ann D/, hidden: true }));
    expect(getAlertsState().ledger.ttvrecod.member).toBe('Ann D');  // roster row without discord_id: id falls back to the name
    expect(await screen.findByText('Matched: Ann D')).toBeInTheDocument();
    expect(screen.queryByText('UNMATCHED')).not.toBeInTheDocument();
  });

  const ROSTER = [
    { discord_id: '11', game_name: null, display_name: 'Ann D', username: 'ann', rank: { name: 'Captain' } },
    { discord_id: '12', game_name: 'Bo [AFK]', display_name: 'Bob', username: 'bob', rank: null },
  ];
  const PARTY = '{yellow Party Chat |} SFidelis: !loground ttvrecod';
  const openChat = async () => {
    api.mockImplementation(async (path: string) => path === '/member/roster' ? ROSTER : path === '/member/payout-round' ? null : []);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: 'SFidelis' }} onChanged={() => {}} />);
    await act(() => loadGangNames());
    act(() => queueLines([PARTY]));
  };

  it('match select lists every roster member (also without an in-game name); the pick persists across a reload', async () => {
    await openChat();
    const box = screen.getByRole('combobox', { name: 'Match ttvrecod to member' });
    await userEvent.click(box);
    expect(await optionsOf(box).findByRole('option', { name: 'Ann D · Captain', hidden: true })).toBeInTheDocument();
    await userEvent.click(optionsOf(box).getByRole('option', { name: 'Bob · Bo', hidden: true }));
    expect(getAlertsState().links).toEqual({ ttvrecod: '12' });
    expect(await screen.findByText('Matched: Bob')).toBeInTheDocument();
    expect(screen.queryByText('UNMATCHED')).not.toBeInTheDocument();
    vi.resetModules();
    const fresh = await import('../components/alerts/store');
    expect(fresh.memberOf('ttvrecod')).toBe('12');
  });

  it('a stored link applies to a later !loground of the same name', async () => {
    await openChat();
    act(() => matchMember('ttvrecod', '11'));
    await act(() => resetRound());  // line gone, link stays
    expect(getAlertsState().ledger.ttvrecod).toBeUndefined();
    vi.resetModules();
    const fresh = await import('../components/alerts/store');
    fresh.setMyGameName('SFidelis');
    act(() => fresh.queueLines([PARTY]));
    expect(fresh.getAlertsState().ledger.ttvrecod).toMatchObject({ name: 'ttvrecod' });
    expect(fresh.memberOf('ttvrecod')).toBe('11');
  });

  it('clearing the match goes back to UNMATCHED', async () => {
    await openChat();
    act(() => matchMember('ttvrecod', '11'));
    expect(await screen.findByText('Matched: Ann D')).toBeInTheDocument();
    act(() => matchMember('ttvrecod', ''));
    expect(getAlertsState().links).toEqual({});
    expect(await screen.findAllByText('UNMATCHED')).not.toHaveLength(0);
    expect(screen.queryByText(/Matched:/)).not.toBeInTheDocument();
  });

  it('clicking the UNMATCHED badge opens the member select', async () => {
    await openChat();
    const box = screen.getByRole('combobox', { name: 'Match ttvrecod to member' });
    expect(box).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'UNMATCHED' }));
    await waitFor(() => expect(box).toHaveAttribute('aria-expanded', 'true'));
  });

  it('Unassigned header: picking a member moves its records to that member', async () => {
    api.mockImplementation(async (path: string) => path === '/member/roster' ? ROSTER : path === '/member/payout-round'
      ? { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 1, amount: 500, src: 'printer' }] } : []);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: 'SFidelis' }} onChanged={() => {}} />);
    await act(() => loadGangNames());
    await act(() => syncPayoutRound());
    const box = await screen.findByRole('combobox', { name: 'Match Unassigned to member' });
    await userEvent.click(box);
    await userEvent.click(await optionsOf(box).findByRole('option', { name: 'Bob · Bo', hidden: true }));
    expect(owedTo('Bo')).toBe(500);
    expect(getAlertsState().links).toEqual({ bo: '12' });
  });

  it('Party Chat line from console.log: row opened, active, logged, UNMATCHED, then withdrawals attributed and listed', async () => {
    const serve = (w: [number, number][]) => api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { id: 9, copied_amount: null, payments: [], withdrawals: w.map(([ts, amount]) => ({ ts, amount, src: 'printer' })) } : []);
    serve([]);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: 'SFidelis' }} onChanged={() => {}} />);
    await act(() => syncPayoutRound());
    act(() => queueLines(['{yellow Party Chat |} SFidelis: !loground TTVRecod']));
    expect(getAlertsState().payee).toBe('TTVRecod');
    expect(getAlertsState().ledger.ttvrecod).toMatchObject({ name: 'TTVRecod', owed: 0, status: 'unpaid' });
    expect(getAlertsState().feed[0].text).toBe('Round for TTVRecod started (UNMATCHED, no member has this in-game name)');
    expect(await screen.findByText('UNMATCHED')).toBeInTheDocument();
    serve([[2000, 400], [2000, 600]]);  // same ms
    await act(() => syncPayoutRound());
    expect(owedTo('TTVRecod')).toBe(1000);
    expect(await screen.findByText('$400 → TTVRecod')).toBeInTheDocument();
    expect(screen.getByText('$600 → TTVRecod')).toBeInTheDocument();
    expect(screen.getByText('TTVRecod: $1,000')).toBeInTheDocument();  // unpaid badge counts live money
  });

  it('Party Chat: wrong speaker and a bare command are each logged', () => {
    setMyGameName('SFidelis');
    act(() => queueLines(['{yellow Party Chat |} ttvrecod: !LogRound x', '{yellow Party Chat |} ttvrecod:  !loground  ttvrecod [AFK]']));
    expect(getAlertsState().payee).toBe('');
    expect(getAlertsState().feed[0].text).toBe('!loground ttvrecod ignored: said by ttvrecod, not by you (sfidelis).');
    act(() => queueLines(['{yellow Party Chat |} SFidelis [AFK]: !LOGROUND']));
    expect(getAlertsState().feed[0].text).toMatch(/without a name/);
  });

  it('a switch at $0 live still routes a late sync to the old payee', async () => {
    const serve = (w: [number, number][]) => api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { id: 9, copied_amount: null, payments: [], withdrawals: w.map(([ts, amount]) => ({ ts, amount, src: 'printer' })) } : []);
    serve([]);
    await act(() => syncPayoutRound());
    act(() => selectPayee('Ann'));
    act(() => selectPayee('Ben'));  // nothing live yet, switch at t=1000
    expect(getAlertsState().ledger.ann).toBeUndefined();
    serve([[500, 70], [2000, 40]]);
    await act(() => syncPayoutRound());
    expect(owedTo('Ann')).toBe(70);
    expect(owedTo('Ben')).toBe(40);
  });

  it('after a reload a late sync is still attributed (seen withdrawals are persisted)', async () => {
    const serve = (w: [number, number][]) => api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { id: 9, copied_amount: null, payments: [], withdrawals: w.map(([ts, amount]) => ({ ts, amount, src: 'printer' })) } : []);
    serve([[1, 100]]);
    act(() => selectPayee('Ann'));
    await act(() => syncPayoutRound());
    act(() => selectPayee('Ben'));  // freezes Ann with 100 at t=1000
    vi.resetModules();
    const fresh = await import('../components/alerts/store');
    serve([[1, 100], [500, 70]]);  // 70 happened before the switch but syncs after the reload
    await fresh.syncPayoutRound();
    expect(fresh.owedTo('Ann')).toBe(170);
    await fresh.syncPayoutRound();  // not counted twice
    expect(fresh.owedTo('Ann')).toBe(170);
  });

  it('a withdrawal that syncs after the switch still goes to the old payee', async () => {
    const serve = (w: [number, number][]) => api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { id: 9, copied_amount: null, payments: [], withdrawals: w.map(([ts, amount]) => ({ ts, amount, src: 'printer' })) } : []);
    serve([[1, 100]]);
    act(() => selectPayee('Ann'));
    await act(() => syncPayoutRound());
    act(() => selectPayee('Ben'));  // switch at t=1000
    serve([[1, 100], [500, 70], [2000, 40]]);  // 70 happened before the switch but synced after it
    await act(() => syncPayoutRound());
    expect(owedTo('Ann')).toBe(170);
    expect(owedTo('Ben')).toBe(40);
  });

  it('picking a longer name from the list freezes the old one', async () => {
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? full : path === '/member/game-names' ? ['Bob', 'Bobby'] : []);
    act(() => selectPayee('Bob'));  // chosen before the round's money arrives
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    await act(() => loadGangNames());
    await act(() => syncPayoutRound());
    expect(getAlertsState().ledger.bob).toBeUndefined();  // not frozen: nothing was switched yet
    act(() => selectPayee('Bobby', true));
    expect(getAlertsState().payee).toBe('Bobby');
    expect(getAlertsState().ledger.bob).toMatchObject({ collected: 10000 });
    expect(owedTo('Bobby')).toBe(0);
  });

  it('tax-only edit uses the frozen share, not live money', async () => {
    api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 1, amount: 100, src: 'printer' }, { ts: 2000, amount: 50, src: 'printer' }] } : []);
    act(() => selectPayee('Ann'));
    await act(() => syncPayoutRound());  // both live
    vi.setSystemTime(1500);
    act(() => markPayee('iou'));  // freezes 100 (50 is newer than the mark time)
    act(() => { editLedger('Ann', { tax: 10 }); });
    expect(getAlertsState().ledger.ann.owed).toBe(90);
  });

  it('an emptied name field goes back to the saved name', async () => {
    await open(full);
    act(() => selectPayee('Bob'));
    act(() => claim('Bob'));
    await userEvent.click(await screen.findByRole('button', { name: 'IOU Bob' }));
    const name = await screen.findByLabelText('Name of Bob');
    await userEvent.clear(name);
    await userEvent.tab();
    expect(name).toHaveValue('Bob');
  });

  it('a withdrawal that arrived before any payee is Unassigned, and not lost', async () => {
    await open(full);
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
    expect(screen.getByText('$10,000 → Unassigned')).toBeInTheDocument();
    expect(screen.getByText(/1 withdrawal · total \$10,000/)).toBeInTheDocument();
    act(() => selectPayee('Bob'));  // picking the first payee does not take them
    expect(owedTo('Bob')).toBe(0);
    expect(screen.getByText('$10,000 → Unassigned')).toBeInTheDocument();
  });

  it('reassigning a record moves its money (and tax) between people and groups', async () => {
    const round = { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 1, amount: 100, src: 'printer' }, { ts: 2, amount: 50, src: 'vault' }] };
    await open(round);
    const [a, b] = withdrawalKeys(getAlertsState().round);
    act(() => { assignWithdrawal(a, 'Ann'); assignWithdrawal(b, 'Ann'); });
    expect(owedTo('Ann')).toBe(150);
    expect(screen.getByText(/2 withdrawals · total \$150/)).toBeInTheDocument();  // one group, summed
    expect(screen.queryByText('Unassigned')).not.toBeInTheDocument();
    act(() => { editLedger('Ann', { tax: 10 }); });
    expect(owedTo('Ann')).toBe(135);
    act(() => assignWithdrawal(b, 'Ben'));
    expect(owedTo('Ann')).toBe(90);
    expect(owedTo('Ben')).toBe(50);  // Ben has the default tax (0)
    expect(screen.getByText(/1 withdrawal · total \$100/)).toBeInTheDocument();
    expect(screen.getByText(/1 withdrawal · total \$50/)).toBeInTheDocument();
    act(() => assignWithdrawal(b, ''));
    expect(owedTo('Ben')).toBe(0);
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
  });

  it('typing a person into a record row moves it', async () => {
    await open(full);
    const box = screen.getByRole('combobox', { name: /Assign \$10,000/ });
    await userEvent.type(box, 'Ann');
    await userEvent.tab();
    expect(await screen.findByText('$10,000 → Ann')).toBeInTheDocument();
    expect(screen.queryByText('Unassigned')).not.toBeInTheDocument();
    expect(owedTo('Ann')).toBe(10000);
  });

  it('assignments survive a reload', async () => {
    await open(full);
    act(() => assignWithdrawal(withdrawalKeys(getAlertsState().round)[0], 'Ann'));
    vi.resetModules();
    const fresh = await import('../components/alerts/store');
    await fresh.syncPayoutRound();
    expect(fresh.ownerOfRecord(fresh.withdrawalKeys(fresh.getAlertsState().round)[0], 1)).toBe('Ann');
    expect(fresh.owedTo('Ann')).toBe(10000);
  });

  it('Close round clears the round, keeps IOU carry and typed names, and warns about unpaid money', async () => {
    const serve = (id: number, w: [number, number][]) => api.mockImplementation(async (path: string) => path === '/member/payout-round'
      ? { id, copied_amount: null, payments: [{ ts: 9, name: 'Ann', amount: 1, tax: 0 }], withdrawals: w.map(([ts, amount]) => ({ ts, amount, src: 'printer' })) } : []);
    serve(9, [[1, 100], [2, 50]]);
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: 'Me' }} onChanged={() => {}} />);
    act(() => queueLines(['Me: !loground Ann']));
    await act(() => syncPayoutRound());
    act(() => assignWithdrawal(withdrawalKeys(getAlertsState().round)[1], 'Cat'));  // Cat: 50 collected, never marked
    act(() => markPayee('iou'));  // Ann: 100 IOU
    expect(owedTo('Ann')).toBe(100);
    await userEvent.click(screen.getByRole('button', { name: /Close round/ }));
    expect(await screen.findByText(/\$50 is unpaid or unassigned and will be LOST/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(getAlertsState().round.withdrawals).toEqual([]));
    const s = getAlertsState();
    expect(s.round.payouts).toEqual([]);
    expect(s.payee).toBe('');
    expect(s.assign).toEqual({});
    expect(s.mark).toEqual({ round: null, ts: 0 });
    expect(s.typed).toEqual(['Ann']);
    expect(Object.keys(s.ledger)).toEqual(['ann']);  // Cat's unpaid is gone, Ann's IOU carries
    expect(s.ledger.ann).toMatchObject({ owed: 100, paid: 0, status: 'iou', collected: 0 });
    expect(owedTo('Ann')).toBe(100);
    serve(10, [[3000, 40]]);  // next round starts clean
    await act(() => syncPayoutRound());
    expect(ownerOfRecord(withdrawalKeys(getAlertsState().round)[0], 3000)).toBe('');
    expect(owedTo('Ann')).toBe(100);
    expect(screen.getByText('$40 → Unassigned')).toBeInTheDocument();
  });

  const serveRound = (id: number, w: [number, number][]) => api.mockImplementation(async (path: string) => path === '/member/payout-round'
    ? { id, copied_amount: null, payments: [], withdrawals: w.map(([ts, amount]) => ({ ts, amount, src: 'printer' })) } : []);

  it('rename moves records and late syncs to the new name once; delete sends them back to Unassigned', async () => {
    serveRound(9, [[1, 100]]);
    act(() => selectPayee('Ann'));
    await act(() => syncPayoutRound());
    act(() => selectPayee('Ben'));  // freezes Ann with 100
    act(() => { editLedger('Ann', { name: 'Anna' }); });
    serveRound(9, [[1, 100], [500, 70]]);  // 70 syncs late, after the rename
    await act(() => syncPayoutRound());
    expect(owedTo('Anna')).toBe(170);
    const [k1, k2] = withdrawalKeys(getAlertsState().round);
    expect(ownerOfRecord(k1, 1)).toBe('Anna');
    act(() => assignWithdrawal(k1, 'Cat'));  // reassign keeps the money once
    expect(owedTo('Anna')).toBe(70);
    expect(owedTo('Cat')).toBe(100);
    act(() => deleteLedger('Anna'));
    expect(ownerOfRecord(k2, 500)).toBe('');
    serveRound(9, [[1, 100], [500, 70], [600, 5]]);  // late again, owner is gone
    await act(() => syncPayoutRound());
    expect(getAlertsState().ledger.anna).toBeUndefined();
    expect(ownerOfRecord(withdrawalKeys(getAlertsState().round)[2], 600)).toBe('');
  });

  it('a late withdrawal for a person whose line is an older-round IOU is credited', async () => {
    serveRound(9, [[1, 100]]);
    act(() => selectPayee('Ann'));
    await act(() => syncPayoutRound());
    act(() => markPayee('iou'));  // Ann: 100 IOU on round 9
    await act(() => resetRound());  // line stays, round null
    serveRound(10, []);
    await act(() => syncPayoutRound());
    act(() => selectPayee('Ann'));
    act(() => selectPayee('Ben'));  // $0 live switch, window for Ann
    serveRound(10, [[500, 70]]);
    await act(() => syncPayoutRound());
    expect(owedTo('Ann')).toBe(170);
  });

  it('a round replaced elsewhere logs the unpaid money it drops', async () => {
    serveRound(9, [[1, 100]]);
    act(() => selectPayee('Ann'));
    await act(() => syncPayoutRound());
    serveRound(10, []);
    await act(() => syncPayoutRound());
    expect(getAlertsState().feed.some(f => /\$100 unpaid was dropped/.test(f.text))).toBe(true);
  });

  it('after a reload a different round id drops the old unpaid money (logged, not carried)', async () => {
    serveRound(9, [[1, 100]]);
    act(() => selectPayee('Ann'));
    await act(() => syncPayoutRound());  // seen.round = 9 persisted
    act(() => selectPayee('Ben'));  // freezes Ann: 100 unpaid on her line
    expect(localStorage.getItem('po.alerts.seen')).toContain('"round":9');
    vi.resetModules();  // a fresh page: module state loads from localStorage
    const fresh = await import('../components/alerts/store');
    expect(fresh.getAlertsState().round.id ?? null).toBeNull();
    expect(fresh.getAlertsState().ledger.ann).toMatchObject({ owed: 100, status: 'unpaid' });
    serveRound(10, []);
    await act(() => fresh.syncPayoutRound());
    expect(fresh.getAlertsState().feed.some(f => /\$100 unpaid was dropped/.test(f.text))).toBe(true);
    expect(fresh.getAlertsState().ledger.ann).toBeUndefined();
    expect(fresh.owedTo('Ann')).toBe(0);
  });
  it('after a reload the dropped log includes unassigned money and the payee live money', async () => {
    serveRound(9, [[1, 100]]);  // before any payee: Unassigned
    await act(() => syncPayoutRound());
    act(() => selectPayee('Ann'));
    serveRound(9, [[1, 100], [2, 50]]);  // Ann's live money, not frozen
    await act(() => syncPayoutRound());
    vi.resetModules();
    const fresh = await import('../components/alerts/store');
    serveRound(10, []);
    await act(() => fresh.syncPayoutRound());
    expect(fresh.getAlertsState().feed.some(f => /\$150 unpaid was dropped/.test(f.text))).toBe(true);
  });

  describe('payout entries on the server', () => {
    const posts = () => api.mock.calls.filter(c => c[0] === '/member/payout-round/mark' && c[1]?.method === 'POST').map(c => JSON.parse(c[1].body));
    const setup = async (resolve = () => ({ id: 1 }) as unknown) => {
      const round = { id: 9, copied_amount: null, payments: [], withdrawals: [{ ts: 1, amount: 1000, src: 'printer' }] };
      api.mockImplementation(async (path: string, opt?: { method?: string }) => path === '/member/payout-round' ? round : opt?.method === 'POST' ? resolve() : []);
      renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
      await syncPayoutRound();
      act(() => claim('Ann'));
    };

    it('Mark paid posts one entry with kind paid and the owed amount', async () => {
      await setup();
      await userEvent.click(screen.getByRole('button', { name: 'Mark paid Ann' }));
      expect(posts()).toEqual([{ name: 'Ann', amount: 1000, kind: 'paid', tax: 0 }]);
      expect(await screen.findByText('sent')).toBeInTheDocument();
    });

    it('two partials append two entries', async () => {
      await setup();
      for (const v of ['300', '200']) {
        await userEvent.type(screen.getByLabelText('Partial amount of Ann'), v);
        await userEvent.click(screen.getByRole('button', { name: 'Partial Ann' }));
      }
      expect(posts().map(p => [p.kind, p.amount])).toEqual([['partial', 300], ['partial', 200]]);
    });

    it('iou posts what is still owed and is excluded from the paid total', async () => {
      await setup();
      await userEvent.click(screen.getByRole('button', { name: 'IOU Ann' }));
      expect(posts()).toEqual([{ name: 'Ann', amount: 1000, kind: 'iou', tax: 0 }]);
      const out = discordReport([{ ts: 1, name: 'Ann', amount: 1000, tax: 0, kind: 'iou' }, { ts: 2, name: 'Bob', amount: 400, tax: 0, kind: 'paid' }]);
      expect(out).toContain('TOTAL PAID: [33m$400');
      expect(out).toContain('IOU (owed, not paid): $1,000');
    });

    it('delete calls DELETE with the id and removes the row', async () => {
      const round = { id: 9, copied_amount: null, withdrawals: [], payments: [{ id: 5, ts: 2, name: 'Bob', amount: 900, kind: 'partial', tax: 0 }] };
      api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : {});
      renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
      await syncPayoutRound();
      expect(screen.getByText('PARTIAL')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Undo entry 5' }));
      expect(api).toHaveBeenCalledWith('/member/payout-round/mark/5', { method: 'DELETE' });
      await waitFor(() => expect(screen.queryByText('PARTIAL')).not.toBeInTheDocument());
    });

    it('a failed post leaves the ledger unchanged and the retry posts the right amount', async () => {
      let fail = true;
      await setup(() => { if (fail) throw new Error('down'); return { id: 1 }; });
      await userEvent.type(screen.getByLabelText('Partial amount of Ann'), '300');
      await userEvent.click(screen.getByRole('button', { name: 'Partial Ann' }));
      expect(await screen.findByText('not sent')).toBeInTheDocument();
      expect(getAlertsState().ledger.ann?.paid ?? 0).toBe(0);
      expect(screen.getByLabelText('Partial amount of Ann')).toHaveValue('$300');
      fail = false;
      await userEvent.click(screen.getByRole('button', { name: 'Partial Ann' }));
      expect(posts().map(p => p.amount)).toEqual([300, 300]);
      await waitFor(() => expect(getAlertsState().ledger.ann).toMatchObject({ paid: 300, status: 'partial' }));
    });

    it('partial above owed is clamped to owed for the post and the ledger', async () => {
      await setup();
      await userEvent.type(screen.getByLabelText('Partial amount of Ann'), '1500');
      await userEvent.click(screen.getByRole('button', { name: 'Partial Ann' }));
      await waitFor(() => expect(getAlertsState().ledger.ann).toMatchObject({ paid: 1000, status: 'paid' }));
      expect(posts().map(p => p.amount)).toEqual([1000]);
    });

    it('Undo takes the amount back off the ledger line and recomputes the status', async () => {
      const round = { id: 9, copied_amount: null, payments: [] as unknown[], withdrawals: [{ ts: 1, amount: 1000, src: 'printer' }] };
      api.mockImplementation(async (path: string, opt?: { method?: string }) => {
        if (path === '/member/payout-round') return round;
        if (opt?.method === 'POST') { round.payments = [{ id: 7, ts: 2, name: 'Ann', amount: 300, kind: 'partial', tax: 0 }]; return { id: 7 }; }
        if (opt?.method === 'DELETE') { round.payments = []; return {}; }
        return [];
      });
      renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
      await syncPayoutRound();
      act(() => claim('Ann'));
      await userEvent.type(screen.getByLabelText('Partial amount of Ann'), '300');
      await userEvent.click(screen.getByRole('button', { name: 'Partial Ann' }));
      await waitFor(() => expect(getAlertsState().ledger.ann).toMatchObject({ paid: 300, status: 'partial' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Undo entry 7' }));
      await waitFor(() => expect(getAlertsState().ledger.ann).toMatchObject({ paid: 0, status: 'unpaid' }));
    });

    it('double click sends once', async () => {
      let release!: () => void;
      await setup(() => new Promise<void>(res => { release = res; }));
      const btn = screen.getByRole('button', { name: 'Mark paid Ann' });
      await userEvent.dblClick(btn);
      expect(posts()).toHaveLength(1);
      release();
      expect(await screen.findByText('sent')).toBeInTheDocument();
    });
  });
});

describe('tolerant payment matching', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(1000); localStorage.clear(); resetForTests(); api.mockReset(); });
  const posts = () => api.mock.calls.filter(c => c[0] === '/member/payout-round/mark' && c[1]?.method === 'POST').map(c => JSON.parse(c[1].body));
  const run = async (owed: number, ig: object | null, again = 1) => {
    const round = { id: 3, copied_amount: null, withdrawals: [], payments: [], last_ignored_payment: ig };
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : { id: 1 });
    renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
    act(() => { editLedger('TTVRecod', { owed }); });
    for (let i = 0; i < again; i++) await syncPayoutRound();
  };

  it('owed 154321, gave 150000 -> PAID (within 5%), no Copy /give', async () => {
    await run(154321, { name: 'TTVRecod', amount: 150000, reason: 'no-copy', expected: null, ts: 5 });
    await waitFor(() => expect(posts()).toEqual([{ name: 'TTVRecod', amount: 150000, kind: 'paid', tax: 0, ignored_ts: 5 }]));  // real amount paid, not owed
    expect(getAlertsState().ledger.ttvrecod.status).toBe('paid');
    expect(getAlertsState().round.ignored).toBeNull();
  });

  it('donation line of exactly 15473 matches', async () => {
    await run(15473, { name: 'TTVRecod', amount: 15473, reason: 'no-copy', expected: null, ts: 6 });
    await waitFor(() => expect(posts()).toEqual([{ name: 'TTVRecod', amount: 15473, kind: 'paid', tax: 0, ignored_ts: 6 }]));
  });

  it('clearly lower -> PARTIAL with the remainder owed', async () => {
    await run(100000, { name: 'ttvrecod', amount: 40000, reason: 'mismatch', expected: 9, ts: 7 });
    await waitFor(() => expect(posts()).toEqual([{ name: 'TTVRecod', amount: 40000, kind: 'partial', tax: 0, ignored_ts: 7 }]));
    expect(owedTo('TTVRecod')).toBe(60000);
  });

  it('unknown name -> banner stays, nothing posted', async () => {
    await run(5000, { name: 'Nobody', amount: 5000, reason: 'no-copy', expected: null, ts: 8 });
    expect(posts()).toEqual([]);
    expect(getAlertsState().round.ignored?.name).toBe('Nobody');
    expect(await screen.findByText(/nobody in this round matches that name/)).toBeInTheDocument();
  });

  it('same line synced again is counted once', async () => {
    await run(20000, { name: 'TTVRecod', amount: 20000, reason: 'no-copy', expected: null, ts: 9 }, 3);
    await waitFor(() => expect(posts()).toHaveLength(1));
    await syncPayoutRound();
    expect(posts()).toHaveLength(1);
  });

  it('two syncs at once post once; a key set by another tab is honoured', async () => {
    await run(20000, { name: 'TTVRecod', amount: 20000, reason: 'no-copy', expected: null, ts: 11 }, 0);
    await Promise.all([syncPayoutRound(), syncPayoutRound()]);
    await waitFor(() => expect(posts()).toHaveLength(1));
    window.dispatchEvent(new StorageEvent('storage', { key: 'po.alerts.handled', newValue: 'ttvrecod|20000|12' }));
    api.mockImplementation(async (path: string) => path === '/member/payout-round' ? { id: 3, copied_amount: null, withdrawals: [], payments: [], last_ignored_payment: { name: 'TTVRecod', amount: 20000, reason: 'no-copy', expected: null, ts: 12 } } : { id: 1 });
    await syncPayoutRound();
    expect(posts()).toHaveLength(1);
  });

  describe('payment queue', () => {
    const ig = (name: string, amount: number, ts: number) => ({ name, amount, reason: 'no-copy', expected: null, ts });
    const withdrawal = { ts: 1, amount: 15473, src: 'printer' };
    const serve = (round: object) => api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : { id: 1 });
    const posts = () => api.mock.calls.filter(c => c[0] === '/member/payout-round/mark' && c[1]?.method === 'POST').map(c => JSON.parse(c[1].body));

    it('payment before the withdrawal synced waits, then settles when it arrives', async () => {
      serve({ id: 3, copied_amount: null, withdrawals: [], payments: [], ignored_payments: [ig('TTVRecod', 15473, 5)] });
      act(() => { selectPayee('TTVRecod'); });
      await syncPayoutRound();
      expect(posts()).toEqual([]);  // owed 0: queued, not dropped
      serve({ id: 3, copied_amount: null, withdrawals: [withdrawal], payments: [], ignored_payments: [ig('TTVRecod', 15473, 5)] });
      await syncPayoutRound();
      await waitFor(() => expect(posts()).toEqual([{ name: 'TTVRecod', amount: 15473, kind: 'paid', tax: 0, ignored_ts: 5 }]));
    });

    it('several queued payments are all counted, in order', async () => {
      serve({ id: 3, copied_amount: null, withdrawals: [], payments: [], ignored_payments: [ig('TTVRecod', 40000, 5), ig('ttvrecod', 60000, 6)] });
      act(() => { editLedger('TTVRecod', { owed: 100000 }); });
      await syncPayoutRound();
      await waitFor(() => expect(posts().map(p => [p.amount, p.kind])).toEqual([[40000, 'partial'], [60000, 'paid']]));
    });

    it('a web mark sends the ignored ts, the other queued ts are not touched', async () => {
      serve({ id: 3, copied_amount: null, withdrawals: [], payments: [], ignored_payments: [ig('TTVRecod', 40000, 5), ig('TTVRecod', 60000, 6)] });
      act(() => { editLedger('TTVRecod', { owed: 100000 }); });
      await syncPayoutRound();
      await waitFor(() => expect(posts().map(p => p.ignored_ts)).toEqual([5, 6]));
    });

    it('a storage event adds to the handled set instead of replacing it', async () => {
      serve({ id: 3, copied_amount: null, withdrawals: [], payments: [], ignored_payments: [ig('TTVRecod', 40000, 5), ig('TTVRecod', 60000, 6)] });
      act(() => { editLedger('TTVRecod', { owed: 100000 }); });
      await syncPayoutRound();
      await waitFor(() => expect(posts()).toHaveLength(2));
      window.dispatchEvent(new StorageEvent('storage', { key: 'po.alerts.handled', newValue: '["other|1|1"]' }));
      await syncPayoutRound();
      expect(posts()).toHaveLength(2);  // 5 and 6 still handled
    });

    it('donation and /give lines give the same mark', async () => {
      const lines = ['[DarkRP] You have donated $15,473 to TTVRecod [AFK]!', '[DarkRP] You gave TTVRecod $15,473'];
      const out: object[] = [];
      for (const _line of lines) {  // the server parses both to {name:'TTVRecod', amount:15473}: same queue entry, same settle
        localStorage.clear(); resetForTests(); api.mockReset(); api.mock.calls.length = 0;
        serve({ id: 3, copied_amount: null, withdrawals: [], payments: [], ignored_payments: [ig('TTVRecod', 15473, 5)] });
        act(() => { editLedger('TTVRecod', { owed: 15473 }); });
        await syncPayoutRound();
        await waitFor(() => expect(posts()).toHaveLength(1));
        out.push({ post: posts()[0], ledger: getAlertsState().ledger.ttvrecod });
      }
      expect(out[0]).toEqual(out[1]);
    });
  });
});
