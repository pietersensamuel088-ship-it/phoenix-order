import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act, screen } from '@testing-library/react';
import { DiscordTarget, mentionOptions, mentionsFrom, mentionValues, useDiscordTarget } from '../components/discord/discord';
import { renderWithProviders } from './render';

const roles = [
  { role_id: '10', name: 'Recruit', position: 1, is_rank: true, color: 0xff6826 },
  { role_id: '20', name: 'Council', position: 9, is_rank: false, color: 0 },
  { role_id: '30', name: 'Bot', position: 50, managed: true },
];
const members = [{ discord_id: '246963577896960002', display_name: 'Tanveer', username: 'tanveer' }];

describe('mention values', () => {
  it('round-trips between picker values and the API object', () => {
    const m = { everyone: true, here: false, roles: ['10'], users: ['246963577896960002'] };
    expect(mentionValues(m)).toEqual(['everyone', 'role:10', 'user:246963577896960002']);
    expect(mentionsFrom(mentionValues(m))).toEqual(m);
    expect(mentionValues(null)).toEqual([]);
    expect(mentionsFrom([])).toEqual({ everyone: false, here: false, roles: [], users: [] });
  });

  it('offers @everyone, @here, roles by position (no bot roles) and members', () => {
    const options = mentionOptions(roles, members);
    expect(options.map(o => o.label)).toEqual(['@everyone', '@here', '@Council', '@Recruit', '@Tanveer']);
    expect(options.find(o => o.value === 'role:10')).toMatchObject({ hint: 'rank', color: '#ff6826' });
  });
});

describe('useDiscordTarget', () => {
  it('starts from the saved mentions and sends them with the post', () => {
    const { result } = renderHook(() => useDiscordTarget('test_key', { here: true, roles: ['10'] }));
    expect(result.current.payload.mentions).toEqual({ everyone: false, here: true, roles: ['10'], users: [] });
    act(() => result.current.setMentions(null));
    expect(result.current.payload.mentions).toEqual({ everyone: false, here: false, roles: [], users: [] });
  });
});

describe('DiscordTarget', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('warns before pinging @everyone', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/announcement-channels') ? [{ key: 'announcement_channel_id', label: 'Announcements', channel_id: '111111111111111111', channel_name: 'news' }]
        : url.endsWith('/discord-roles') ? roles : members), { status: 200 })));
    try { localStorage.setItem('test_everyone', 'announcement_channel_id'); } catch {}
    function Harness() {
      const target = useDiscordTarget('test_everyone', { everyone: true });
      return <DiscordTarget target={target} />;
    }
    renderWithProviders(<Harness />);
    expect(await screen.findByText(/@everyone pings every member of the server/)).toBeInTheDocument();
    expect(screen.getByText(/only notified when it is first posted/)).toBeInTheDocument();
  });
});
