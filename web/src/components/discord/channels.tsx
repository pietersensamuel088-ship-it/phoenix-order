import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Box, Button, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { api, Row } from '../../lib/api';
import { Select } from '../common/select';
import { notify } from '../../app/ui';
import { Eyebrow } from '../common/blocks';
import { invalidateDiscordTargets } from './discord';

// Settings card: which Discord channel each bot message goes to. Empty = the default from the code / .env.
export function ChannelsCard() {
  const [data, setData] = useState<Row>();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const load = () => api('/channel-settings')
    .then((value: Row) => {
      setData(value);
      setDraft(Object.fromEntries(value.settings.map((s: Row) => [s.key, s.override || ''])));
    })
    .catch((e: any) => notify.error(e.message));
  useEffect(() => { load(); }, []);
  const byId = useMemo(() => new Map<string, Row>((data?.channels || []).map((c: Row) => [c.id, c])), [data]);
  const options = useMemo(() => (data?.channels || []).map((c: Row) => ({ value: c.id, label: `#${c.name}`, hint: c.category || '' })), [data]);

  if (!data) return <Paper p="lg" radius="md">
    <Group gap="sm"><Loader size="sm" /><Text c="dimmed">Loading channels…</Text></Group>
  </Paper>;

  const changed = data.settings.filter((s: Row) => (draft[s.key] || '') !== (s.override || ''));
  const label = (id?: string | null) => !id ? 'not set' : byId.get(id) ? `#${byId.get(id)!.name}` : `unknown channel ${id}`;
  const save = async () => {
    setBusy(true);
    try {
      await api('/channel-settings', {
        method: 'PUT',
        body: JSON.stringify({ values: Object.fromEntries(changed.map((s: Row) => [s.key, draft[s.key] || null])) }),
      });
      invalidateDiscordTargets();
      notify.success(`Saved ${changed.length} channel${changed.length === 1 ? '' : 's'}. The bot applies them within a minute.`);
      load();
    } catch (e: any) {
      notify.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  const groups = [...new Set<string>(data.settings.map((s: Row) => s.group))];

  return <Paper p="lg" radius="md">
    <Stack gap="md">
      <Group justify="space-between">
        <Eyebrow>Discord channels</Eyebrow>
        <Badge variant="light">{data.settings.filter((s: Row) => s.override).length} customised</Badge>
      </Group>
      <Text size="sm" c="dimmed">
        Where the bot posts each kind of message. Leave a channel on its default to use the value from the bot's configuration.
        Changes apply within a minute, no restart needed.
      </Text>
      {data.changelog?.warning && <Alert color="yellow" variant="light">Changelog: {data.changelog.warning}</Alert>}
      {!data.bot_reported && <Alert color="yellow" variant="light">
        The bot hasn't reported its channels yet. Start the bot once so defaults and the channel list appear.
      </Alert>}
      {groups.map(group => <Stack gap="sm" key={group}>
        <Title order={5} tt="uppercase" c="dimmed">{group}</Title>
        {data.settings.filter((s: Row) => s.group === group).map((s: Row) => {
          const current = draft[s.key] || '';
          const isCustom = Boolean(current);
          return <Group key={s.key} justify="space-between" align="flex-start" wrap="wrap" gap="sm">
            <Box miw={200} flex={1}>
              <Text size="sm" fw={600}>{s.label}</Text>
              <Text size="xs" c="dimmed">{s.description}</Text>
              <Text size="xs" c="dimmed">Default: {label(s.default)}</Text>
            </Box>
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <Select
                w={240}
                aria-label={s.label}
                value={current || s.default || ''}
                onChange={value => setDraft({ ...draft, [s.key]: value === s.default ? '' : value })}
                placeholder="Choose a channel"
                searchPlaceholder="Search channels…"
                options={options}
              />
              {isCustom && <Button
                variant="default"
                onClick={() => setDraft({ ...draft, [s.key]: '' })}
                title="Go back to the default channel"
              >
                Use default
              </Button>}
            </Group>
          </Group>;
        })}
      </Stack>)}
      <Group gap="xs">
        <Button loading={busy} disabled={!changed.length} onClick={save}>
          {changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'No changes'}
        </Button>
        {changed.length > 0 && <Button variant="default" disabled={busy} onClick={load}>Discard</Button>}
      </Group>
    </Stack>
  </Paper>;
}
