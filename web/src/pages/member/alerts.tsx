import { useEffect, useState } from 'react';
import { Accordion, ActionIcon, Alert, Anchor, Badge, Box, Button, Code, Grid, Group, NumberInput, Paper, Popover, ScrollArea, Slider, Stack, Switch, Table, Tabs, Text, Title } from '@mantine/core';
import { LuCircleHelp, LuFileText, LuHistory, LuKeyRound, LuPlay, LuRefreshCw, LuSquare, LuSettings, LuTriangleAlert, LuUsers } from 'react-icons/lu';
import { FormModal } from '../../components/common/blocks';
import { api, Row } from '../../lib/api';
import { useStoredState } from '../../lib/storage';
import { confirmAction } from '../../app/ui';
import { AlertModule, clampTax } from '../../components/alerts/engine';
import { FeedItem, ImportReport, closeReport, openReport, canWatchFiles, pickConsoleLog, playAlert, primeAudio, rereadConsoleLog, stopWatching, updateSettings, setMyGameName, useAlerts } from '../../components/alerts/store';
import { TrayStatus } from '../../components/alerts/tray-status';
import { moduleInfo, time } from '../../components/alerts/common';
import { GameNameField, MutinyStaffCard, TrayTokenCard } from '../../components/alerts/setup-cards';
import { ScannerTab, TerritoryTab, TeamTab, ModuleSwitch } from '../../components/alerts/module-tabs';
import { PayoutsTab } from '../../components/alerts/payouts-tab';

const GMOD_LOG = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\GarrysMod\\garrysmod\\console.log';
// Chrome blocks Program Files in the file picker; a hard link elsewhere is the same file and isn't blocked.
const LINK_CMD = `mklink /H "%USERPROFILE%\\Documents\\gmod-console.log" "${GMOD_LOG}"`;

/** Person header line: name and tax editable in place (saved on blur), owed read-only, settle + copy buttons act on this person. */

const offset = (s: number) => `+${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const clock = (iso: string | null) => iso ? time(new Date(iso).getTime()) : '—';

/** Latest game events: who joined, and who left before / after joining was closed. */
export function EventsTab() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Record<number, boolean>>({});
  useEffect(() => {
    let alive = true;
    const load = () => { if (document.hidden) return; api('/member/events/recent?limit=5')
      .then(data => { if (alive) { setRows(data); setError(''); } })
      .catch(e => { if (alive) setError((e as Error).message); }); };
    load();
    const timer = setInterval(load, 10000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  return <Stack>
    {error && <Alert color="red" variant="light">{error}</Alert>}
    {rows === null && !error && <Text size="sm" c="dimmed">Loading…</Text>}
    {rows?.length === 0 && <Text size="sm" c="dimmed">No events yet.</Text>}
    {rows?.map((e, i) => {
      const left: Row[] = e.left || [], joined: Row[] = e.joined || [];
      const after = left.filter(x => x.after_lock), before = left.filter(x => !x.after_lock);
      const status = e.ended_at ? ['Ended', 'gray'] : e.locked_at ? ['Joining Closed', 'red'] : ['Joining Open', 'green'];
      return <Paper key={e.started_at} p="sm" radius="md" withBorder>
        <Group justify="space-between" align="flex-start">
          <Group gap="sm"><Text fw={700}>{e.name || 'Event'}</Text><Badge variant="light" color={status[1]}>{status[0]}</Badge></Group>
          <Text size="xs" c="dimmed" ff="monospace">Started {clock(e.started_at)} · Locked {clock(e.locked_at)} · Ended {clock(e.ended_at)}</Text>
        </Group>
        <Text fw={600} size="sm" mt="sm">Left after joining closed ({after.length})</Text>
        {after.length === 0 ? <Text size="sm" c="dimmed">Nobody.</Text> : <Table><Table.Tbody>
          {after.map((x, j) => <Table.Tr key={j}><Table.Td>{x.player}</Table.Td><Table.Td ff="monospace">{clock(x.at)}</Table.Td>
            <Table.Td c="dimmed">{offset(x.seconds_after_lock)} after lock</Table.Td></Table.Tr>)}
        </Table.Tbody></Table>}
        <Text fw={600} size="sm" mt="sm">Left while joining open ({before.length})</Text>
        {before.length === 0 ? <Text size="sm" c="dimmed">Nobody.</Text> : <Table><Table.Tbody>
          {before.map((x, j) => <Table.Tr key={j}><Table.Td>{x.player}</Table.Td><Table.Td ff="monospace">{clock(x.at)}</Table.Td></Table.Tr>)}
        </Table.Tbody></Table>}
        <Button variant="subtle" size="compact-sm" mt="sm" onClick={() => setOpen(o => ({ ...o, [i]: !o[i] }))}>
          Joined ({e.joined_count ?? joined.length})
        </Button>
        {open[i] && <Table><Table.Tbody>
          {joined.map((x, j) => <Table.Tr key={j}><Table.Td>{x.player}</Table.Td><Table.Td ff="monospace">{clock(x.at)}</Table.Td></Table.Tr>)}
        </Table.Tbody></Table>}
      </Paper>;
    })}
  </Stack>;
}

// ─────────── Page ───────────

const feedBadge: Record<FeedItem['module'], { label: string; color: string }> = {
  ...moduleInfo, raid: { label: 'Raid kill', color: 'red' }, sit: { label: 'Sit', color: 'violet' }, system: { label: 'System', color: 'gray' },
};

const ACTIVITY_KEY = 'po.alerts.activityOpen';

function ActivityFeed() {
  const feed = useAlerts().feed;
  const [open, setOpen] = useStoredState(ACTIVITY_KEY, raw => raw !== '0', v => v ? '1' : '0');
  const toggle = (v: string | null) => setOpen(!!v);
  return <Accordion variant="contained" radius="md" mt="md" value={open ? 'activity' : null} onChange={toggle}>
    <Accordion.Item value="activity">
      <Accordion.Control>Activity</Accordion.Control>
      <Accordion.Panel>
    {feed.length
      ? <ScrollArea.Autosize mah={260}>
        <Stack gap={4}>
          {feed.map(f => <Group key={f.id} gap="sm" wrap="nowrap" align="flex-start">
            <Text size="xs" c="dimmed" ff="monospace" mt={2}>{time(f.ts)}</Text>
            <Badge size="xs" variant="light" color={feedBadge[f.module].color} mt={3}>{feedBadge[f.module].label}</Badge>
            <Text size="sm" c={f.muted ? 'dimmed' : undefined}>{f.text}</Text>
          </Group>)}
        </Stack>
      </ScrollArea.Autosize>
      : <Text size="sm" c="dimmed">Nothing yet. Connect your console.log to start.</Text>}
      </Accordion.Panel>
    </Accordion.Item>
  </Accordion>;
}

const when = (t?: number | string) => t == null ? '—' : new Date(t).toLocaleString();

const REPORT_KIND: Record<string, string> = { territory: 'Turf alerts', turfwar: 'Turf wars', turf_won: 'Turf results' };

function ImportReportModal({ report, onClose }: { report: ImportReport; onClose: () => void }) {
  return <FormModal title="Import report" close={onClose}>
    <Stack gap="sm">
      <Text size="sm">
        {report.full ? 'Whole file' : 'Older lines'}: {report.lines.toLocaleString()} lines read · {when(report.from)} to {when(report.to)}
      </Text>
      {report.errors.length > 0 && <Alert color="red" icon={<LuTriangleAlert />} title={report.failed ? 'Import failed' : 'Problems'}>
        {report.errors.map((e, i) => <Text key={i} size="sm">{e}</Text>)}
      </Alert>}
      <Table withTableBorder>
        <Table.Thead><Table.Tr>
          <Table.Th>Kind</Table.Th><Table.Th>Found</Table.Th><Table.Th>New saved</Table.Th><Table.Th>Duplicates</Table.Th><Table.Th>Too old</Table.Th><Table.Th>Ignored</Table.Th>
        </Table.Tr></Table.Thead>
        <Table.Tbody>
          {Object.entries(report.byKind).map(([kind, c]) => <Table.Tr key={kind}>
            <Table.Td>{REPORT_KIND[kind] ?? kind}</Table.Td><Table.Td>{c.found}</Table.Td><Table.Td>{c.saved}</Table.Td><Table.Td>{c.dup}</Table.Td><Table.Td>{c.old}</Table.Td><Table.Td>{c.ignored}</Table.Td>
          </Table.Tr>)}
        </Table.Tbody>
      </Table>
      {[['territory', 'Turf alerts'], ['turfwar', 'Turf wars'], ['turf_won', 'Turf results']].map(([kind, title]) => {
        const rows = report.turf.filter(t => (t.kind ?? 'territory') === kind);
        return rows.length > 0 && <Stack gap={2} key={kind}>
          <Text fw={700}>{title}</Text>
          {rows.map((t, i) => <Text key={i} size="sm">{t.name} · {when(t.at)}{t.winner ? ` · won by ${t.winner}` : ''}</Text>)}
        </Stack>;
      })}
    </Stack>
  </FormModal>;
}

function SettingsMenu({ me, onChanged }: { me: Row; onChanged: () => void }) {
  const s = useAlerts();
  const live = s.status === 'live';
  return <Popover width={360} position="bottom-end" trapFocus withArrow shadow="md">
    <Popover.Target><ActionIcon variant="default" size="lg" aria-label="Alert settings"><LuSettings /></ActionIcon></Popover.Target>
    <Popover.Dropdown>
      <Box mah="75vh" className="u-overflow-y-auto">
      <Stack gap="sm">
        <Badge size="lg" variant="dot" color={live ? 'teal' : s.status === 'error' ? 'red' : 'gray'}>{s.statusText}</Badge>
        {s.fileName && <Text size="xs" c="dimmed" truncate>{s.fileName} · {s.lines.toLocaleString()} new lines read</Text>}
        {!canWatchFiles() && <Alert color="red" variant="light" icon={<LuTriangleAlert />} title="This browser can't watch files">
          Open this page in <b>Google Chrome</b> or <b>Microsoft Edge</b> on your PC. Firefox, Safari and phones are not supported.
        </Alert>}
        <Button variant="light" leftSection={<LuFileText />} onClick={pickConsoleLog} disabled={!canWatchFiles()}>Read console file</Button>
        {live && <Button variant="default" leftSection={<LuSquare />} onClick={() => stopWatching()}>Stop</Button>}
        {canWatchFiles() && <Button variant="light" leftSection={<LuRefreshCw />} disabled={s.replaying}
          onClick={async () => {
            if (!await confirmAction({ title: 'Re-read the whole console.log?', message: 'Saves every scanner trip, turf alert and kill in the file for the stats — no sounds, nothing posted. Events already saved are not counted twice. Sits are skipped.', confirmLabel: 'Re-read' })) return;
            primeAudio(); rereadConsoleLog();
          }}>Re-read whole file</Button>}
        {s.report && <Button variant="subtle" leftSection={<LuHistory />} onClick={() => openReport()}>Last import report</Button>}
        <Button variant="light" leftSection={<LuPlay />} onClick={() => { primeAudio(); playAlert('scanner', 'Alerts are working'); }}>Test sound</Button>
        {(Object.keys(moduleInfo) as AlertModule[]).map(m => <Switch key={m} label={`${moduleInfo[m].label} alerts`} checked={s.settings.enabled[m]}
          onChange={e => updateSettings({ enabled: { ...s.settings.enabled, [m]: e.currentTarget.checked } })} />)}
        <Box>
          <Text size="xs" c="dimmed" mb={6}>Volume</Text>
          <Slider value={s.settings.volume} onChange={volume => updateSettings({ volume })} label={v => `${v}%`} thumbLabel="Volume" />
        </Box>
        <Switch label="Voice announcements" checked={s.settings.voice} onChange={e => updateSettings({ voice: e.currentTarget.checked })} />
        <Switch
          label="Post my alerts to Discord"
          description="Posted once, even when several members see it"
          checked={s.settings.share}
          onChange={e => updateSettings({ share: e.currentTarget.checked })}
        />
        <NumberInput
          label="Cooldown (seconds)"
          description="Same scanner / territory"
          min={2} max={60} size="xs"
          value={s.settings.cooldownSec}
          onChange={v => updateSettings({ cooldownSec: Math.max(2, Number(v) || 10) })}
        />
        <NumberInput label="Tax cut" suffix="%" min={0} max={100} allowDecimal={false}
          value={clampTax(s.settings.taxRate) || ''} onChange={v => updateSettings({ taxRate: clampTax(Number(v) || 0) })} />
        <GameNameField key={me.game_name || ''} me={me} onChanged={onChanged} />
        <Anchor href="/guide/console-log" size="sm">Setup guides</Anchor>
        <Anchor href="/about" size="sm">About</Anchor>
      </Stack>
      </Box>
    </Popover.Dropdown>
  </Popover>;
}

/** Top-header controls shown on the alerts page: tray status, tray app pairing, settings cog. */
export function AlertsHeaderActions({ me, onChanged }: { me: Row; onChanged: () => void }) {
  return <Group gap="xs" wrap="nowrap">
    <TrayStatus />
    <Popover width={440} position="bottom-end" trapFocus withArrow shadow="md">
      <Popover.Target><Button variant="default" leftSection={<LuKeyRound />}>Tray app</Button></Popover.Target>
      <Popover.Dropdown><TrayTokenCard /></Popover.Dropdown>
    </Popover>
    <SettingsMenu me={me} onChanged={onChanged} />
  </Group>;
}

function LogsModal({ onClose }: { onClose: () => void }) {
  return <FormModal title="All logs" close={onClose} size="xl">
    <Tabs defaultValue="scanner" keepMounted={false}>
      <Tabs.List mb="md">
        <Tabs.Tab value="scanner" leftSection={moduleInfo.scanner.icon}>{moduleInfo.scanner.label}</Tabs.Tab>
        <Tabs.Tab value="territory" leftSection={moduleInfo.territory.icon}>{moduleInfo.territory.label}</Tabs.Tab>
        <Tabs.Tab value="team" leftSection={<LuUsers />}>Team</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="scanner"><ScannerTab /></Tabs.Panel>
      <Tabs.Panel value="territory"><TerritoryTab /></Tabs.Panel>
      <Tabs.Panel value="team"><TeamTab /></Tabs.Panel>
    </Tabs>
  </FormModal>;
}

function PayoutsCard() {
  const [infoOpen, setInfoOpen] = useState(false);
  return <Paper p="sm" radius="md" h="100%">
    <Group justify="space-between" wrap="wrap" gap="xs" mb="xs">
      <Title order={5}>Payouts</Title>
      <Group gap="xs" wrap="nowrap">
        <ModuleSwitch module="payouts" />
        <ActionIcon variant="subtle" size="sm" aria-label="Payouts help" onClick={() => setInfoOpen(true)}><LuCircleHelp /></ActionIcon>
      </Group>
    </Group>
    <PayoutsTab />
    {infoOpen && <FormModal title="Payouts info" close={() => setInfoOpen(false)}>
      <Stack gap="sm">
        <Text size="sm">Adds up what you withdraw from printers and bot racks, takes the tax cut and gives you one ready-to-paste <Code>/give</Code>.</Text>
        <Alert color="blue" variant="light" icon={<LuTriangleAlert />}>Withdrawals open a round automatically.</Alert>
        <Text size="sm" c="dimmed">Nothing collected yet? Withdraw from a printer or bot rack first.</Text>
        <Text size="sm" c="dimmed">The Copy /give button shows the amount once something is collected.</Text>
        <Text size="sm" c="dimmed">After you copy the /give, pay that exact amount in game — the payment gets matched automatically and added to the paid list.</Text>
      </Stack>
    </FormModal>}
  </Paper>;
}

export function AlertsPage({ me }: { me: Row; onChanged: () => void }) {
  const s = useAlerts();
  const [logs, setLogs] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  setMyGameName(me.game_name || '');  // only my own !loground lines pick the payee
  return <>
    <Group mb="md" justify="flex-end" gap="xs">
      {me.is_staff && <Button variant="light" leftSection={<LuHistory />} w={140} onClick={() => setEventsOpen(true)}>Event logs</Button>}
      <Button variant="light" leftSection={<LuHistory />} w={140} onClick={() => setLogs(true)}>See all logs</Button>
    </Group>
    {s.reportOpen && s.report && <ImportReportModal report={s.report} onClose={closeReport} />}
    {logs && <LogsModal onClose={() => setLogs(false)} />}
    {eventsOpen && <FormModal title="Event Logs" close={() => setEventsOpen(false)} size="xl"><EventsTab /></FormModal>}
    <Grid gap="md">
      <Grid.Col span={{ base: 12, md: me.is_staff ? 8 : 12 }}>
        <Box maw={me.is_staff ? undefined : 600} h="100%"><PayoutsCard /></Box>
      </Grid.Col>
      {me.is_staff && <Grid.Col span={{ base: 12, md: 4 }}><MutinyStaffCard /></Grid.Col>}
    </Grid>
    <ActivityFeed />
  </>;
}
