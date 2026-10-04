import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hasPermission } from '../pages/command-center';
import { formatAuditSummary } from '../pages/audit';
import { MemberActions, MembersPage } from '../pages/members';
import { renderWithProviders } from './render';

describe('hasPermission (mirrors the backend require())', () => {
  it('grants everything to admin', () => expect(hasPermission(['admin'], 'blacklist.manage')).toBe(true));
  it('lets loa.manage imply loa.read only', () => {
    expect(hasPermission(['loa.manage'], 'loa.read')).toBe(true);
    expect(hasPermission(['loa.read'], 'loa.manage')).toBe(false);
  });
  it('denies when permissions are unknown', () => {
    expect(hasPermission(undefined, 'members.read')).toBe(false);
    expect(hasPermission([], 'members.read')).toBe(false);
  });
});

describe('formatAuditSummary', () => {
  it('describes rank changes', () => {
    expect(formatAuditSummary('promote', { name: 'Recruit' }, { name: 'Sergeant' })).toBe('Rank change: Recruit → Sergeant');
    expect(formatAuditSummary('demote', null, { position: 3 })).toBe('Rank change: Unranked → Position 3');
  });
  it('describes blacklist additions', () => {
    expect(formatAuditSummary('blacklist_added', null, { steam_id64: '76561198000000000', in_game_name: 'Bad Guy' }))
      .toBe('SteamID64: 76561198000000000 · In-game: Bad Guy');
  });
  it('falls back to scalar fields and skips diagnostics', () => {
    expect(formatAuditSummary('something_new', null, { channel: 'general', count: 3, diagnostics: 'x', nested: { a: 1 } })).toBe('Channel: general · Count: 3');
    expect(formatAuditSummary('something_new', null, null)).toBeNull();
  });
});

const members = [
  { discord_id: '1', display_name: 'Alice', username: 'alice', status: 'online', rank: { role_id: '10', name: 'Captain' }, loa: false, blacklisted: false },
  { discord_id: '2', display_name: 'Bob', username: 'bobby', status: 'offline', rank: null, loa: true, blacklisted: false },
];

describe('MembersPage', () => {
  it('searches by name/username/ID and opens a profile', async () => {
    const onProfile = vi.fn();
    renderWithProviders(<MembersPage rows={members} ranks={[{ role_id: '10', name: 'Captain', active: true }]} onProfile={onProfile} />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Search' }), 'bobby');
    expect(screen.queryByText('Alice')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Bob'));
    expect(onProfile).toHaveBeenCalledWith('2');
  });
  it('shows presence as text, not colour alone', () => {
    renderWithProviders(<MembersPage rows={members} ranks={[]} onProfile={() => {}} />);
    expect(screen.getAllByText(/Online/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Offline/).length).toBeGreaterThan(0);
  });
});

describe('MemberActions', () => {
  const ranks = [{ role_id: '10', name: 'Recruit', position: 1 }, { role_id: '20', name: 'Sergeant', position: 5 }, { role_id: '30', name: 'Captain', position: 9 }];
  const can = () => true;
  it('hides Demote for unranked members', () => {
    renderWithProviders(<MemberActions data={{ member: { discord_id: '2', display_name: 'Bob', rank: null }, loas: [] }} ranks={ranks} can={can} onDone={() => {}} />);
    expect(screen.getByRole('button', { name: /Elevate/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Demote/ })).not.toBeInTheDocument();
  });
  it('only offers ranks below the acting staff member', async () => {
    renderWithProviders(<MemberActions data={{ member: { discord_id: '2', display_name: 'Bob', rank: { role_id: '10', name: 'Recruit', position: 1 } }, loas: [] }}
      ranks={ranks} can={can} onDone={() => {}} actorPosition={9} />);
    await userEvent.click(screen.getByRole('button', { name: /Elevate/ }));
    const form = screen.getByRole('button', { name: /Confirm elevation/ }).closest('form')!;
    await userEvent.click(within(form).getByPlaceholderText(/Select rank|rank/i));
    expect(screen.getByRole('option', { name: /Sergeant/, hidden: true })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Captain/, hidden: true })).not.toBeInTheDocument();
  });
});
