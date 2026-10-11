import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from './render';
import { MeetingCard } from '../components/meeting/meeting-settings';

const api = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', async importOriginal => ({ ...(await importOriginal<object>()), api }));

const settings = { weekday: 4, time: '23:00', reminder_minutes: 60, timezone: 'Africa/Johannesburg', every: 1, unit: 'weeks', anchor: null, dm_reminders: true, skip: ['2026-10-16'], upcoming: [{ date: '2026-10-09', skipped: false }, { date: '2026-10-16', skipped: true }] };

const open = async () => {
  api.mockImplementation(async (path: string) => path === '/meeting/settings' ? settings : []);
  renderWithProviders(<MeetingCard />);
  await screen.findByText('2026-10-09');
};
const posted = () => api.mock.calls.find(([p]) => p === '/meeting/skip')!;

describe('meeting skip', () => {
  beforeEach(() => api.mockReset());

  it('skips without a DM by default', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Skip meeting' }));
    expect(JSON.parse(posted()[1].body)).toEqual({ date: '2026-10-09', notify: false });
  });

  it('skips with a DM when the box is ticked', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await userEvent.click(await screen.findByLabelText('Send a DM to everyone about this skip?'));
    await userEvent.click(screen.getByRole('button', { name: 'Skip meeting' }));
    expect(JSON.parse(posted()[1].body)).toEqual({ date: '2026-10-09', notify: true });
  });

  it('unskips a skipped meeting', async () => {
    await open();
    expect(screen.getByText('skipped')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unskip' }));
    expect(api).toHaveBeenCalledWith('/meeting/skip/2026-10-16', { method: 'DELETE' });
  });
});
