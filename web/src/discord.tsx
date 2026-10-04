import React, { useEffect, useState } from 'react';
import { Checkbox, Stack, Text } from '@mantine/core';
import { api, Row } from './api';
import { Select } from './select';
import { notify } from './ui';

// Announcement channels (Settings → Discord channels) the bot can post announcements to.
// Successful loads are cached for the session; a failed load is not, so the next editor retries.
let cached: Promise<Row[]> | undefined;
const loadTargets = () => {
  if (!cached) {
    const request: Promise<Row[]> = api('/announcement-channels').catch(() => {
      if (cached === request) cached = undefined;
      return [];
    });
    cached = request;
  }
  return cached;
};

/** Forget the cached channel list (call after the channel settings change). */
export const invalidateDiscordTargets = () => { cached = undefined; };

const remembered = (key: string) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch {} };

/** Where to post on publish. Remembers the last choice per editor (`storageKey`) for this browser. */
export function useDiscordTarget(storageKey: string) {
  const [targets, setTargets] = useState<Row[]>([]);
  const [postTo, setPostTo] = useState(() => remembered(storageKey));
  const [ping, setPing] = useState(true);
  useEffect(() => {
    let alive = true;
    loadTargets().then(list => {
      if (!alive) return;
      setTargets(list);
      setPostTo(old => list.some(t => t.key === old && t.channel_id) ? old : '');
    });
    return () => { alive = false; };
  }, []);
  const choose = (value: string) => { setPostTo(value); remember(storageKey, value); };
  return { targets, postTo, setPostTo: choose, ping, setPing, payload: { post_to: postTo || null, ping } };
}

export function DiscordTarget({ target }: { target: ReturnType<typeof useDiscordTarget> }) {
  const ready = target.targets.filter(t => t.channel_id);
  const options = [
    { value: '', label: 'Website only' },
    ...ready.map(t => ({ value: t.key, label: `Discord · ${t.label}`, hint: t.channel_name ? `#${t.channel_name}` : '' })),
  ];
  return <Stack gap="xs">
    <Select label="Post to" value={target.postTo} onChange={target.setPostTo} options={options} searchPlaceholder="Search channels…" />
    {target.postTo && <Checkbox
      label="Notify @mentioned members and roles"
      checked={target.ping}
      onChange={e => target.setPing(e.currentTarget.checked)}
    />}
    {!ready.length && <Text size="xs" c="dimmed">
      No announcement channels yet. An admin can set them in Settings → Discord channels → Announcements.
    </Text>}
  </Stack>;
}

/** Toasts for the `discord` part of a save response; waits for the bot to post. */
export async function reportDiscord(result?: Row) {
  if (!result) return;
  if (!result.ok) {
    notify.error(`Saved, but not posted to Discord${result.channel ? ` (${result.channel})` : ''}: ${result.error}`);
    return;
  }
  for (let i = 0; i < 15; i++) {
    await new Promise(r => setTimeout(r, 2000));
    try {
      const action = await api(`/actions/${result.action_id}`);
      if (action.status === 'completed') {
        const r = action.result || {};
        notify.success(`${r.edited ? 'Updated' : 'Posted'} in Discord: ${r.channel_name ? `#${r.channel_name}` : result.channel}.`);
        return;
      }
      if (action.status === 'failed') { notify.error(`Not posted to Discord: ${action.error}`); return; }
    } catch { /* keep waiting */ }
  }
  notify.info(`Queued for ${result.channel}. The bot will post it as soon as it's online.`);
}
