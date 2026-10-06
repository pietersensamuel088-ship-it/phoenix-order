import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from './render';
import { resetForTests, syncPayoutRound } from '../member/alerts/store';
import { AlertsPage } from '../member/alerts';

const api = vi.hoisted(() => vi.fn());
vi.mock('../api', async importOriginal => ({ ...(await importOriginal<object>()), api }));

const open = async (round: object | null) => {
  api.mockImplementation(async (path: string) => path === '/member/payout-round' ? round : []);
  renderWithProviders(<AlertsPage me={{ discord_id: '1', game_name: null }} onChanged={() => {}} />);
  await syncPayoutRound();
};
const full = {
  id: 7, copied_amount: null,
  withdrawals: [{ ts: 1, amount: 10000, src: 'printer' }],
  payments: [{ ts: 2, name: 'Bob', amount: 9000, tax: 10 }],
};

describe('payout tab', () => {
  beforeEach(() => { localStorage.clear(); resetForTests(); api.mockReset(); });

  it('has no Start button and says rounds open themselves', async () => {
    await open(null);
    expect(screen.queryByText('Open payout round')).not.toBeInTheDocument();
    expect(screen.queryByText('Withdrawals open a round automatically.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Payouts help' }));
    expect(await screen.findByText('Withdrawals open a round automatically.')).toBeInTheDocument();
  });

  it('disables Copy /give when nothing is collected', async () => {
    await open(null);
    expect(screen.getByRole('button', { name: /Copy \/give/ })).toBeDisabled();
  });

  it('disables Close round without a round id', async () => {
    await open(null);
    expect(screen.getByRole('button', { name: /Close round/ })).toBeDisabled();
  });

  it('enables Close round and Copy /give with a round', async () => {
    await open(full);
    await waitFor(() => expect(screen.getByRole('button', { name: /Close round/ })).toBeEnabled());
    expect(screen.getByRole('button', { name: /Copy \/give/ })).toBeEnabled();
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

  it('takes an integer custom tax and drops the decimal', async () => {
    await open(null);
    const input = screen.getByLabelText('Custom tax rate');
    await userEvent.type(input, '7.5');
    expect(input).toHaveValue('75%');
  });
});
