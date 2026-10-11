import React, { useEffect, useRef, useState } from 'react';
import { Accordion, ActionIcon, Avatar, Badge, Button, Grid, Group, Loader, Paper, SegmentedControl, Select, Stack, Table, Text, Tooltip } from '@mantine/core';
import { LuChevronDown, LuChevronRight, LuRotateCcw } from 'react-icons/lu';
import { api, Row } from '../lib/api';
import { useStoredState } from '../lib/storage';
import { confirmAction, notify } from '../app/ui';
import { EmptyState, PageHeader as Header, Person, StatGrid } from '../components/common/blocks';

// Command Center → Game Alerts: what members' game consoles reported, and how each raid on the base went.

const RANGES = [{ value: '1', label: '24 hours' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }];
const OUTCOME_COLOR: Record<string, string> = { lost: 'red', defended: 'teal', fight: 'orange', no_kills: 'gray' };
const CARDS = ['raids', 'turf', 'scanner', 'territory', 'payouts', 'week', 'reporters', 'purge'];
const CLOSED_KEY = 'po.gameAlerts.closed';
const readOpen = (raw: string | null) => { let closed: unknown = []; try { closed = JSON.parse(raw || '[]'); } catch { /* none closed */ } return CARDS.filter(id => !(Array.isArray(closed) ? closed : []).includes(id)); };
const writeOpen = (open: string[]) => JSON.stringify(CARDS.filter(id => !open.includes(id)));
const time = (value: string) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const day = (value: string) => new Date(value).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

const kd = (kills: number, deaths: number) => Math.round((deaths ? kills / deaths : kills) * 100) / 100;

/** One row per player seen in a turf-war kill. Sorted by kills desc, then K/D asc. */
export function buildLeaderboard(fights: Row[], ourNames: string[] = []) {
  const ours = new Set(ourNames.map(n => n.toLowerCase()));
  const map = new Map<string, { player: string; kills: number; deaths: number; wars: Set<string>; ours: boolean }>();
  const get = (name: string) => {
    if (!map.has(name)) map.set(name, { player: name, kills: 0, deaths: 0, wars: new Set(), ours: ours.has(name.toLowerCase()) });
    return map.get(name)!;
  };
  fights.filter(f => f.war).forEach((f, i) => (f.kills || []).forEach((k: Row) => {
    const war = `${f.territory}${f.start}${i}`;
    const a = get(k.killer); a.kills++; a.wars.add(war); if (k.killer_ours) a.ours = true;
    const v = get(k.victim); v.deaths++; v.wars.add(war); if (k.victim_ours) v.ours = true;
  }));
  return [...map.values()]
    .map(({ wars, ...p }) => ({ ...p, kd: kd(p.kills, p.deaths), wars: wars.size }))
    .sort((a, b) => b.kills - a.kills || b.kd - a.kd);
}

export function turfSummary(fights: Row[]) {
  const wars = fights.filter(f => f.war);
  const our_kills = wars.reduce((n, f) => n + (f.won || 0), 0);
  const our_deaths = wars.reduce((n, f) => n + (f.lost || 0), 0);
  return {
    wars: wars.length, our_kills, our_deaths, kd: kd(our_kills, our_deaths),
    wins: wars.filter(f => f.outcome === 'defended').length, losses: wars.filter(f => f.outcome === 'lost').length,
  };
}

function TurfScoreboard({ fights, ourNames }: { fights: Row[]; ourNames: string[] }) {
  const [all, setAll] = useState(false);
  const [openWar, setOpenWar] = useState<string[]>([]);
  const [war, setWar] = useState('all');
  const wars = fights.filter(f => f.war);
  const warKey = (f: Row) => `${f.territory}${f.start}`;
  const warOptions = [{ value: 'all', label: 'All wars' }, ...wars.map(f => ({ value: warKey(f), label: `${day(f.start)} · ${time(f.start)} · ${f.territory}` }))];
  const shownWars = war === 'all' ? wars : wars.filter(f => warKey(f) === war);
  const board = buildLeaderboard(shownWars, ourNames);
  const sum = turfSummary(shownWars);
  const rows = all ? board : board.slice(0, 10);
  return <Stack gap="md">
    <Select size="xs" w={320} aria-label="War" data={warOptions} value={war} onChange={v => setWar(v || 'all')} allowDeselect={false} />
    <StatGrid stats={[
      { label: 'Wars', value: sum.wars }, { label: 'Our kills', value: sum.our_kills }, { label: 'Our deaths', value: sum.our_deaths },
      { label: 'K/D', value: sum.kd }, { label: 'Wins / losses', value: `${sum.wins} / ${sum.losses}` },
    ]} />
    <Table>
      <Table.Thead><Table.Tr><Table.Th>#</Table.Th><Table.Th>Player</Table.Th><Table.Th ta="right">Kills</Table.Th><Table.Th ta="right">Deaths</Table.Th><Table.Th ta="right">K/D</Table.Th><Table.Th ta="right">Wars</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>
        {rows.map((p, i) => <Table.Tr key={p.player}>
          <Table.Td>{i + 1}</Table.Td>
          <Table.Td>{p.ours ? <Text size="sm" fw={700} c="ember">{p.player}</Text> : <Text size="sm">{p.player}</Text>}</Table.Td>
          <Table.Td ta="right">{p.kills}</Table.Td><Table.Td ta="right">{p.deaths}</Table.Td><Table.Td ta="right">{p.kd}</Table.Td><Table.Td ta="right">{p.wars}</Table.Td>
        </Table.Tr>)}
      </Table.Tbody>
    </Table>
    {board.length > 10 && <Button size="xs" variant="subtle" onClick={() => setAll(!all)}>{all ? 'Show top 10' : `Show all (${board.length})`}</Button>}
    <Table>
      <Table.Thead><Table.Tr><Table.Th /><Table.Th>When</Table.Th><Table.Th>Territory</Table.Th><Table.Th>Winner</Table.Th><Table.Th ta="right">Kills</Table.Th><Table.Th ta="right">Deaths</Table.Th><Table.Th ta="right">Duration</Table.Th><Table.Th>Seen by</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>
        {shownWars.map(f => {
          const key = `${f.territory}${f.start}`;
          const isOpen = openWar.includes(key);
          const minutes = Math.max(1, Math.round((new Date(f.end).getTime() - new Date(f.start).getTime()) / 60000));
          return <React.Fragment key={key}>
            <Table.Tr style={{ cursor: 'pointer' }} onClick={() => setOpenWar(isOpen ? openWar.filter(k => k !== key) : [...openWar, key])}>
              <Table.Td><ActionIcon size="xs" variant="subtle" color="gray" aria-label={isOpen ? 'Hide kills' : 'Show kills'}>{isOpen ? <LuChevronDown /> : <LuChevronRight />}</ActionIcon></Table.Td>
              <Table.Td>{day(f.start)} · {time(f.start)}</Table.Td>
              <Table.Td>{f.territory}</Table.Td>
              <Table.Td>{f.winner ? <Badge size="sm" color="ember" variant="light">{f.winner} won</Badge> : '-'}</Table.Td>
              <Table.Td ta="right">{f.won}</Table.Td><Table.Td ta="right">{f.lost}</Table.Td><Table.Td ta="right">{minutes} min</Table.Td>
              <Table.Td><Avatar.Group spacing="xs">{(f.reporters || []).slice(0, 5).map((p: Row) => <Tooltip key={p.discord_id} label={p.name} withArrow>
                <Avatar src={p.avatar_url || null} size={22} radius="xl" alt={p.name} />
              </Tooltip>)}</Avatar.Group></Table.Td>
            </Table.Tr>
            {isOpen && <Table.Tr><Table.Td /><Table.Td colSpan={7}>
              <Stack gap={4}>{f.kills.length ? f.kills.map((k: Row, i: number) => <KillLine key={i} kill={k} />) : <Text size="xs" c="dimmed">No kills involving us were seen.</Text>}</Stack>
            </Table.Td></Table.Tr>}
          </React.Fragment>;
        })}
      </Table.Tbody>
    </Table>
  </Stack>;
}

function AlertSection({ value, title, count, children }: { value: string; title: string; count?: number | string; children: React.ReactNode }) {
  return <Accordion.Item value={value}>
    <Accordion.Control>
      <Group gap="sm"><Text fw={700} tt="uppercase">{title}</Text>{count !== undefined && <Badge variant="light" color="gray">{count}</Badge>}</Group>
    </Accordion.Control>
    <Accordion.Panel>{children}</Accordion.Panel>
  </Accordion.Item>;
}

function KillLine({ kill }: { kill: Row }) {
  const color = kill.side === 'lost' ? 'red' : kill.side === 'won' ? 'teal' : 'dimmed';
  const note = kill.side === 'lost' ? 'we lost someone' : kill.side === 'won' ? 'we got a kill' : 'unclear';
  return <Group gap="sm" wrap="nowrap">
    <Text size="xs" c="dimmed" ff="monospace">{time(kill.at)}</Text>
    <Text size="sm" c={color === 'dimmed' ? 'dimmed' : undefined}>
      <b>{kill.killer}</b>{kill.killer_ours && <Text span size="xs" c="ember"> (ours)</Text>} killed <b>{kill.victim}</b>
      {kill.victim_ours && <Text span size="xs" c="ember"> (ours)</Text>}
      {kill.weapon && <Text span size="xs" c="dimmed"> · {kill.weapon}</Text>}
    </Text>
    <Badge size="xs" variant="light" color={color === 'dimmed' ? 'gray' : color}>{note}</Badge>
  </Group>;
}

function RaidCard({ raid }: { raid: Row }) {
  const minutes = Math.max(1, Math.round((new Date(raid.end).getTime() - new Date(raid.start).getTime()) / 60000));
  const turf = raid.type === 'turf';
  return <Paper p="md" radius="md" withBorder>
    <Group justify="space-between" wrap="wrap" gap="xs" mb="xs">
      <Group gap="sm">
        <Badge color={OUTCOME_COLOR[raid.outcome]} variant="filled">{raid.outcome_label}</Badge>
        <Text fw={700}>{turf ? raid.territory : raid.intruders.join(', ')}</Text>
        {turf && <Text size="sm" c="dimmed">{raid.alerts} capture alert{raid.alerts === 1 ? '' : 's'}</Text>}
        {turf && raid.winner && <Badge size="sm" color="ember" variant="light">{raid.winner} won</Badge>}
        {(raid.won > 0 || raid.lost > 0) && <Group gap={4}>
          <Badge size="sm" color="teal" variant="light">{raid.won} kills</Badge>
          <Badge size="sm" color="red" variant="light">{raid.lost} deaths</Badge>
        </Group>}
      </Group>
      <Text size="sm" c="dimmed">{day(raid.start)} · {time(raid.start)} · {minutes} min</Text>
    </Group>
    <Stack gap={4}>
      {(raid.trips || []).map((trip: Row, i: number) => <Group key={`t${i}`} gap="sm" wrap="nowrap">
        <Text size="xs" c="dimmed" ff="monospace">{time(trip.at)}</Text>
        <Text size="sm">Scanner {trip.num} tripped by <b>{trip.who}</b>{trip.job && <Text span size="xs" c="dimmed"> ({trip.job})</Text>}</Text>
      </Group>)}
      {raid.kills.map((kill: Row, i: number) => <KillLine key={`k${i}`} kill={kill} />)}
      {!raid.kills.length && <Text size="xs" c="dimmed">No kills involving us were seen{turf ? ' during the capture' : ' after the trips'}.</Text>}
    </Stack>
    <Group gap={6} mt="sm">
      <Text size="xs" c="dimmed">Seen by</Text>
      <Avatar.Group spacing="xs">
        {raid.reporters.slice(0, 8).map((p: Row) => <Tooltip key={p.discord_id} label={p.name} withArrow>
          <Avatar src={p.avatar_url || null} size={22} radius="xl" alt={p.name} />
        </Tooltip>)}
      </Avatar.Group>
      {raid.reporters.length > 8 && <Text size="xs" c="dimmed">+{raid.reporters.length - 8}</Text>}
    </Group>
  </Paper>;
}

/** Alerts each member reported this week. Restarts every Monday; admins can reset it sooner. */
function WeeklyCounters({ canReset }: { canReset: boolean }) {
  const [data, setData] = useState<Row>();
  const load = () => api('/game-alerts/counters').then(setData).catch((e: Error) => notify.error(e.message));
  useEffect(() => { load(); }, []);
  const reset = async () => {
    if (!await confirmAction({ title: 'Reset the weekly counters?', message: 'Everyone starts from 0 again. Raids, turf fights and alert history are kept.', confirmLabel: 'Reset', danger: true })) return;
    try { await api('/game-alerts/counters/reset', { method: 'POST' }); notify.success('Counters reset'); load(); } catch (e) { notify.error((e as Error).message); }
  };
  return <AlertSection value="week" title="This week" count={data?.people.length}>
    {canReset && <Group justify="flex-end" mb="sm"><Button size="xs" variant="subtle" color="gray" leftSection={<LuRotateCcw />} onClick={reset}>Reset</Button></Group>}
    {!data ? <Loader size="xs" /> : data.people.length
      ? <Table>
        <Table.Thead><Table.Tr><Table.Th>Member</Table.Th><Table.Th ta="right">Alerts</Table.Th><Table.Th ta="right">Kills seen</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {data.people.map((p: Row) => <Table.Tr key={p.discord_id}>
            <Table.Td><Person avatar={p.avatar_url} name={p.name} size={24} /></Table.Td>
            <Table.Td ta="right">{p.reports - p.kill}</Table.Td>
            <Table.Td ta="right">{p.kill}</Table.Td>
          </Table.Tr>)}
        </Table.Tbody>
      </Table>
      : <Text size="sm" c="dimmed">Nothing reported since {new Date(data.since).toLocaleString()}.</Text>}
    {data && <Text size="xs" c="dimmed" mt="sm">Counting since {new Date(data.since).toLocaleString()} · next automatic reset {new Date(data.next_reset).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</Text>}
  </AlertSection>;
}

export function GameAlertsPage({ canReset = false }: { canReset?: boolean }) {
  const [days, setDays] = useState('7');
  const [data, setData] = useState<Row>();
  const latest = useRef(0);
  const [open, toggle] = useStoredState(CLOSED_KEY, readOpen, writeOpen);

  useEffect(() => {
    const load = async () => {
      const request = ++latest.current;
      try {
        const value = await api(`/game-alerts/overview?days=${days}`);
        if (request === latest.current) setData(value);
      } catch (e) {
        if (request === latest.current) notify.error((e as Error).message);
      }
    };
    load();
    const timer = setInterval(load, 30000);
    return () => { clearInterval(timer); latest.current++; };
  }, [days]);

  const range = <SegmentedControl data={RANGES} value={days} onChange={setDays} />;
  if (!data) return <>
    <Header title="Game Alerts" subtitle="Scanner trips, raids and captures reported from members' game consoles." actions={range} />
    <Group gap="sm"><Loader size="sm" /><Text c="dimmed">Loading alerts…</Text></Group>
  </>;

  return <>
    <Header title="Game Alerts" subtitle="Scanner trips, raids and captures reported from members' game consoles." actions={range} />
    <StatGrid stats={[
      { label: 'Scanner trips', value: data.totals.scanner },
      { label: 'Raids', value: data.raids.length },
      { label: 'We got killed', value: data.outcomes.lost },
      { label: 'Defended', value: data.outcomes.defended },
      { label: 'Turf wars', value: data.turf.wars },
      { label: 'Turf alerts', value: data.totals.territory },
    ]} />

    <Group gap="xs" mb="sm">
      <Button size="xs" variant="subtle" onClick={() => toggle(CARDS)}>Expand all</Button>
      <Button size="xs" variant="subtle" onClick={() => toggle([])}>Collapse all</Button>
    </Group>

    <Grid gap="lg">
      <Grid.Col span={{ base: 12, lg: 8 }}>
        <Accordion multiple variant="separated" radius="md" value={open} onChange={toggle}>
          <AlertSection value="raids" title="Raids" count={data.raids.length}>
            <Text size="sm" c="dimmed" mb="md">
              A raid is a scanner trip plus everything that followed within 5 minutes. Kills are matched on members' saved in-game names,
              and whoever tripped a scanner counts as an intruder. Only we lost people: <b>we got killed</b>; only they did: <b>defended</b>;
              both: <b>fight</b>.
            </Text>
            {data.raids.length
              ? <Stack gap="sm">{data.raids.map((raid: Row) => <RaidCard key={raid.start} raid={raid} />)}</Stack>
              : <EmptyState title="No raids">No scanner trips were reported in this period.</EmptyState>}
          </AlertSection>

          <AlertSection value="turf" title="Turf wars" count={data.turf.wars}>
            <Text size="sm" c="dimmed" mb="md">
              A turf war is the server-wide "TURF WAR started" announcement plus the kills involving members in the 5 minutes after it.
              {' '}{data.turf.wars} wars · <Text span c="teal" fw={700}>{data.turf.won} kills</Text> · <Text span c="red" fw={700}>{data.turf.lost} deaths</Text>
            </Text>
            {data.turf_fights.some((f: Row) => f.war)
              ? <TurfScoreboard fights={data.turf_fights} ourNames={[]} />
            : <EmptyState title="No turf wars">No turf wars were reported in this period.</EmptyState>}
          </AlertSection>
        </Accordion>
      </Grid.Col>

      <Grid.Col span={{ base: 12, lg: 4 }}>
        <Accordion multiple variant="separated" radius="md" value={open} onChange={toggle}>
          <AlertSection value="scanner" title="Who raids us" count={data.intruders.length}>
            {data.intruders.length
              ? <Table>
                <Table.Thead><Table.Tr><Table.Th>Player</Table.Th><Table.Th ta="right">Trips</Table.Th><Table.Th ta="right">Kills</Table.Th><Table.Th ta="right">Died</Table.Th></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {data.intruders.map((p: Row) => <Table.Tr key={p.name}>
                    <Table.Td><Text size="sm" fw={600}>{p.name}</Text></Table.Td>
                    <Table.Td ta="right">{p.trips}</Table.Td>
                    <Table.Td ta="right" c={p.kills ? 'red' : undefined}>{p.kills}</Table.Td>
                    <Table.Td ta="right" c={p.deaths ? 'teal' : undefined}>{p.deaths}</Table.Td>
                  </Table.Tr>)}
                </Table.Tbody>
              </Table>
              : <Text size="sm" c="dimmed">Nobody tripped a scanner.</Text>}
          </AlertSection>

          <WeeklyCounters canReset={canReset} />

          <AlertSection value="reporters" title="Top reporters" count={data.reporters.length}>
            {data.reporters.length
              ? <Stack gap="xs">{data.reporters.map((p: Row) => <Group key={p.discord_id} justify="space-between" wrap="nowrap">
                <Person avatar={p.avatar_url} name={p.name} size={28} />
                <Badge variant="light" color="gray">{p.reports}</Badge>
              </Group>)}</Stack>
              : <Text size="sm" c="dimmed">No member reported anything yet.</Text>}
          </AlertSection>

          <AlertSection value="territory" title="Turf alerts" count={data.totals.territory}>
            {data.territories.length
              ? <Stack gap={4}>{data.territories.map((t: Row) => <Group key={t.name} justify="space-between">
                <Text size="sm">{t.name}</Text><Badge variant="light" color="lime">{t.captures}</Badge>
              </Group>)}</Stack>
              : <Text size="sm" c="dimmed">No turf alerts.</Text>}
          </AlertSection>

          <AlertSection value="payouts" title="Payouts" count={data.totals.payout}>
            <Text size="sm" c="dimmed">{data.totals.payout} payouts recorded · ${data.payout_total.toLocaleString()} paid</Text>
          </AlertSection>

          <AlertSection value="purge" title="Purge">
            <EmptyState title="No purges">Purge tracking is coming soon.</EmptyState>
          </AlertSection>
        </Accordion>
      </Grid.Col>
    </Grid>
  </>;
}
