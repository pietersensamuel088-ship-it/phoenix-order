import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Code, Group, Paper, Stack, Switch, Text } from '@mantine/core';
import { LuVolume2 } from 'react-icons/lu';
import { api, Row } from '../../lib/api';
import { AlertModule, TERRITORIES } from './engine';
import { FeedItem, playAlert, primeAudio, updateSettings, useAlerts } from './store';
import { time } from './common';

export function ModuleSwitch({ module }: { module: AlertModule }) {
  const s = useAlerts();
  return <Switch
    size="md"
    label="Alerts on"
    checked={s.settings.enabled[module]}
    onChange={e => updateSettings({ enabled: { ...s.settings.enabled, [module]: e.currentTarget.checked } })}
  />;
}

function LastAlert({ item, empty }: { item?: FeedItem; empty: string }) {
  return <Paper p="md" radius="md" withBorder>
    <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">Last alert</Text>
    {item
      ? <Group justify="space-between" mt={4}><Text fw={700}>{item.text}</Text><Text size="sm" c="dimmed">{time(item.ts)}</Text></Group>
      : <Text size="sm" c="dimmed" mt={4}>{empty}</Text>}
  </Paper>;
}

function ModuleFeed({ module }: { module: AlertModule }) {
  const items = useAlerts().feed.filter(f => f.module === module || (module === 'scanner' && f.module === 'raid'));
  if (!items.length) return null;
  return <Stack gap={4} mt="md">
    {items.slice(0, 15).map(f => <Group key={f.id} gap="sm" wrap="nowrap">
      <Text size="xs" c="dimmed" ff="monospace">{time(f.ts)}</Text>
      <Text size="sm" c={f.muted ? 'dimmed' : undefined}>{f.text}{f.muted && ' (muted)'}</Text>
    </Group>)}
  </Stack>;
}

// ─────────── Modules ───────────

export function ScannerTab() {
  const s = useAlerts();
  return <Stack>
    <Group justify="space-between">
      <Text c="dimmed" size="sm" maw={620}>Beeps and says which scanner tripped, then shows who did it and their job.
        Kills in the 5 minutes after a trip that involve the intruder or a gang member are logged too, so staff can see how the raid went.</Text>
      <ModuleSwitch module="scanner" />
    </Group>
    <LastAlert item={s.last.scanner} empty="No scanner trips yet — the next one will show up here." />
    <Text size="xs" c="dimmed">Reacts to lines like <Code>Scanner 2 was tripped by John (Thief).</Code></Text>
    <ModuleFeed module="scanner" />
  </Stack>;
}

function TurfFights() {
  const fights = useAlerts().turf;
  if (!fights.length) return null;
  return <Paper p="md" radius="md" withBorder>
    <Text size="xs" c="dimmed" tt="uppercase" mb="sm" className="u-letter-spacing-1px">Turf fights — kills involving the gang</Text>
    <Stack gap="xs">
      {fights.map(f => {
        const live = Date.now() - f.last <= 5 * 60 * 1000;
        return <Group key={`${f.name}:${f.start}`} justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Text fw={700}>{f.name}</Text>
            {live && <Badge size="xs" color="red" variant="filled">live</Badge>}
            <Text size="xs" c="dimmed">since {time(f.start)}</Text>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Badge color="teal" variant="light">{f.kills} kills</Badge>
            <Badge color="red" variant="light">{f.deaths} deaths</Badge>
          </Group>
        </Group>;
      })}
    </Stack>
    <Text size="xs" c="dimmed" mt="sm">Counts kills by and of members with a saved in-game name, for 5 minutes after each alert.</Text>
  </Paper>;
}

export function TerritoryTab() {
  const s = useAlerts();
  return <Stack>
    <Group justify="space-between">
      <Text c="dimmed" size="sm" maw={620}>Sounds a siren and announces which gang territory is being captured.</Text>
      <ModuleSwitch module="territory" />
    </Group>
    <LastAlert item={s.last.territory} empty="No captures yet — the next attack will show up here." />
    <TurfFights />
    <Paper p="md" radius="md" withBorder>
      <Text size="xs" c="dimmed" tt="uppercase" mb="sm" className="u-letter-spacing-1px">Sound preview</Text>
      <Group gap="xs">
        {TERRITORIES.map(name => <Button key={name} size="xs" variant="default" leftSection={<LuVolume2 />}
          onClick={() => { primeAudio(); playAlert('territory', `${name} is being captured`); }}>{name}</Button>)}
      </Group>
    </Paper>
    <Text size="xs" c="dimmed">Reacts to <Code>Your gang territory Car Park is being captured!</Code> and <Code>TURF WAR started for Car Park!</Code></Text>
    <ModuleFeed module="territory" />
  </Stack>;
}


const kindInfo: Record<string, { label: string; color: string }> = {
  scanner: { label: 'Scanner', color: 'cyan' }, territory: { label: 'Territory', color: 'lime' }, payout: { label: 'Payout', color: 'yellow' },
  raid: { label: 'Raid', color: 'red' },
};

/** What every member reported in the last 24 hours, merged the same way the bot posts it. */
export function TeamTab() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () => api('/member/game-alerts')
      .then(data => { if (alive) { setRows(data); setError(''); } })
      .catch(e => { if (alive) setError((e as Error).message); });
    load();
    const timer = setInterval(load, 15000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  return <Stack>
    <Text c="dimmed" size="sm">Alerts from every member in the last 24 hours. When several members see the same scanner trip or capture,
      it is posted to Discord only once and everyone who saw it is listed here.</Text>
    {error && <Alert color="red" variant="light">{error}</Alert>}
    {rows === null && !error && <Text size="sm" c="dimmed">Loading…</Text>}
    {rows?.length === 0 && <Text size="sm" c="dimmed">No team alerts in the last 24 hours.</Text>}
    {rows?.map(r => <Paper key={r.id} p="sm" radius="md" withBorder>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Group gap="sm" wrap="nowrap" miw={0}>
          <Badge size="sm" variant="light" color={kindInfo[r.kind]?.color || 'gray'}>{kindInfo[r.kind]?.label || r.kind}</Badge>
          <Text size="sm" fw={600}>{r.text}</Text>
        </Group>
        <Text size="xs" c="dimmed" ff="monospace">{time(new Date(r.at).getTime())}</Text>
      </Group>
      <Text size="xs" c="dimmed" mt={4}>
        Seen by {r.reporters.join(', ')} · {r.posted ? 'posted to Discord' : r.from_log ? 'read later from a console log, not posted' : 'waiting for the bot'}
      </Text>
    </Paper>)}
  </Stack>;
}
