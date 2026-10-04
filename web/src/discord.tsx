import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Checkbox, Stack, Text } from '@mantine/core';
import { api, Row } from './api';
import { MultiSelect, Option, Select } from './select';
import { notify } from './ui';
import { roleColor } from './format';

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

// Roles and members offered in the Mention picker; loaded once per session, failures retried next time.
const lists: Record<string, Promise<Row[]> | undefined> = {};
const loadList = (path: string) => {
  if (!lists[path]) {
    const request: Promise<Row[]> = api(path).catch(() => {
      if (lists[path] === request) lists[path] = undefined;
      return [];
    });
    lists[path] = request;
  }
  return lists[path]!;
};

/** Who an announcement pings when posted (stored with the announcement). */
export type Mentions = { everyone: boolean; here: boolean; roles: string[]; users: string[] };
export const noMentions = (): Mentions => ({ everyone: false, here: false, roles: [], users: [] });

/** Picker values ('everyone', 'here', 'role:<id>', 'user:<id>') <-> the API's mentions object. */
export const mentionValues = (m?: Partial<Mentions> | null): string[] => [
  ...(m?.everyone ? ['everyone'] : []), ...(m?.here ? ['here'] : []),
  ...(m?.roles || []).map(id => `role:${id}`), ...(m?.users || []).map(id => `user:${id}`),
];
export const mentionsFrom = (values: string[]): Mentions => ({
  everyone: values.includes('everyone'),
  here: values.includes('here'),
  roles: values.filter(v => v.startsWith('role:')).map(v => v.slice(5)),
  users: values.filter(v => v.startsWith('user:')).map(v => v.slice(5)),
});

/** Options: @everyone and @here first, then Discord roles (ranks marked), then members. */
export function mentionOptions(roles: Row[], members: Row[]): Option[] {
  return [
    { value: 'everyone', label: '@everyone', hint: 'everyone in the server' },
    { value: 'here', label: '@here', hint: 'everyone online now' },
    ...roles.filter(r => !r.managed).sort((a, b) => b.position - a.position)
      .map(r => ({ value: `role:${r.role_id}`, label: `@${r.name}`, hint: r.is_rank ? 'rank' : 'role', color: roleColor(r.color) })),
    ...members.map(m => ({ value: `user:${m.discord_id}`, label: `@${m.display_name}`, hint: `@${m.username}` })),
  ];
}

const remembered = (key: string) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch {} };

/** Where to post on publish. Remembers the last choice per editor (`storageKey`) for this browser. */
export function useDiscordTarget(storageKey: string, initialMentions?: Partial<Mentions> | null) {
  const [targets, setTargets] = useState<Row[]>([]);
  const [postTo, setPostTo] = useState(() => remembered(storageKey));
  const [ping, setPing] = useState(true);
  const [mentions, setMentionsState] = useState<string[]>(() => mentionValues(initialMentions));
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
  /** Load the saved mentions of an announcement being edited (or clear them for a new one). */
  const setMentions = (m?: Partial<Mentions> | null) => setMentionsState(mentionValues(m));
  return {
    targets, postTo, setPostTo: choose, ping, setPing, mentions, setMentionValues: setMentionsState, setMentions,
    payload: { post_to: postTo || null, ping, mentions: mentionsFrom(mentions) },
  };
}

export function DiscordTarget({ target }: { target: ReturnType<typeof useDiscordTarget> }) {
  const ready = target.targets.filter(t => t.channel_id);
  const [roles, setRoles] = useState<Row[]>([]), [members, setMembers] = useState<Row[]>([]);
  useEffect(() => {
    let alive = true;
    loadList('/discord-roles').then(list => { if (alive) setRoles(list); });
    loadList('/members').then(list => { if (alive) setMembers(list); });
    return () => { alive = false; };
  }, []);
  const mentionChoices = useMemo(() => mentionOptions(roles, members), [roles, members]);
  const massPing = target.mentions.includes('everyone') || target.mentions.includes('here');
  const options = [
    { value: '', label: 'Website only' },
    ...ready.map(t => ({ value: t.key, label: `Discord · ${t.label}`, hint: t.channel_name ? `#${t.channel_name}` : '' })),
  ];
  return <Stack gap="xs">
    <Select label="Post to" value={target.postTo} onChange={target.setPostTo} options={options} searchPlaceholder="Search channels…" />
    {target.postTo && <>
      <MultiSelect
        showLabel label="Mention" placeholder="Nobody: post without pinging"
        description="Added at the top of the Discord post. People are only notified when it is first posted, not when you edit it later."
        options={mentionChoices} value={target.mentions} onChange={target.setMentionValues}
      />
      {massPing && <Alert color="orange" variant="light" p="xs">
        {target.mentions.includes('everyone') ? '@everyone pings every member of the server.' : '@here pings everyone who is online.'}
      </Alert>}
      <Checkbox
        label="Also notify @mentions typed in the text"
        checked={target.ping}
        onChange={e => target.setPing(e.currentTarget.checked)}
      />
    </>}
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
