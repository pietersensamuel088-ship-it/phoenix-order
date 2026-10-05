import React, { useEffect, useState } from 'react';
import {
  Accordion, ActionIcon, Alert, Badge, Box, Button, Code, Group, List, NumberInput, Paper, ScrollArea, SegmentedControl, SimpleGrid, Slider,
  Stack, Stepper, Switch, Table, Tabs, Text, TextInput, Title,
} from '@mantine/core';
import {
  LuBookOpen, LuCircleDollarSign, LuCopy, LuDownload, LuFileText, LuHistory, LuKeyRound, LuTrash2, LuMapPin, LuMinus, LuPlay, LuPlus, LuRadar, LuRefreshCw, LuRotateCcw, LuSquare,
  LuSave, LuTriangleAlert, LuUserRound, LuUsers, LuVolume2,
} from 'react-icons/lu';
import { FormModal, PageHeader } from '../../components';
import { api, ApiError, errorMessage, isUnauthorized, Row } from '../../api';
import { notify, confirmAction } from '../../ui';
import { AlertModule, SIT_BIND, TERRITORIES, clampTax, discordReport, roundNet, roundTotal, taxCut } from './engine';
import {
  FeedItem, ImportReport, adjustSits, closeReport, openReport, canWatchFiles, copyGive, loadGangNames, loadMySits, syncPayoutRound, pickConsoleLog, resetMySits, playAlert, primeAudio, resetRound, rereadConsoleLog, requestPayoutReRead, stopWatching, updateSettings,
  useAlerts,
} from './store';
import { TrayStatus } from './tray-status';

const GMOD_LOG = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\GarrysMod\\garrysmod\\console.log';
// Chrome blocks Program Files in the file picker; a hard link elsewhere is the same file and isn't blocked.
const LINK_CMD = `mklink /H "%USERPROFILE%\\Documents\\gmod-console.log" "${GMOD_LOG}"`;

const moduleInfo: Record<AlertModule, { label: string; color: string; icon: React.ReactNode }> = {
  scanner: { label: 'Base Scanner', color: 'cyan', icon: <LuRadar /> },
  territory: { label: 'Territory', color: 'lime', icon: <LuMapPin /> },
  payouts: { label: 'Payouts', color: 'yellow', icon: <LuCircleDollarSign /> },
};

async function copy(text: string, what = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    notify.success(what);
  } catch {
    notify.error('Could not copy automatically — select the text and press Ctrl+C.');
  }
}

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour12: false });

// ─────────── In-game name ───────────

/** Raid kills are only kept when they involve whoever tripped a scanner or a gang member, known by these names. */
function GameNameField({ me, onChanged }: { me: Row; onChanged: () => void }) {
  const [value, setValue] = useState<string>(me.game_name || '');
  const [busy, setBusy] = useState(false);
  const saved = (me.game_name || '') === value.trim();
  const save = async () => {
    setBusy(true);
    try {
      await api('/member/game-name', { method: 'PUT', body: JSON.stringify({ game_name: value.trim() || null }) });
      notify.success(value.trim() ? 'In-game name saved' : 'In-game name removed');
      loadGangNames();
      onChanged();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return <Group align="flex-end" gap="sm" wrap="nowrap">
    <TextInput
      style={{ flex: 1 }}
      maw={360}
      label="Your in-game name"
      description="Exactly as it shows in the kill feed, so raid kills involving you are logged"
      placeholder="e.g. Lil Stick"
      leftSection={<LuUserRound />}
      value={value}
      maxLength={100}
      onChange={e => setValue(e.currentTarget.value)}
    />
    <Button variant="light" leftSection={<LuSave />} loading={busy} disabled={saved} onClick={save}>Save</Button>
  </Group>;
}

// ─────────── Sit counter (staff) ───────────

function SitCounter() {
  const sits = useAlerts().sits;
  useEffect(() => { loadMySits(); }, []);
  const reset = async () => {
    if (!await confirmAction({ title: 'Reset your sit counter?', message: 'Your count goes back to 0. It also resets by itself every Monday.', confirmLabel: 'Reset', danger: true })) return;
    try { await resetMySits(); notify.success('Sit counter reset'); } catch (e) { notify.error((e as Error).message); }
  };
  const adjust = async (delta: 1 | -1) => {
    try { await adjustSits(delta); } catch (e) { notify.error((e as Error).message); }
  };
  return <Paper p="md" radius="md" mb="md">
    <Group justify="space-between" wrap="wrap" gap="sm">
      <Box maw={640}>
        <Text fw={700}>Sit counter</Text>
        <Text size="sm" c="dimmed">Paste this once in your Garry's Mod console (open it with <Code>~</Code>), then press <b>F9</b> every time you take a sit.
          It only writes a note in your own console — nothing is sent in game — and the sit is added to your staff stats.</Text>
        <Group gap="xs" mt="xs" wrap="nowrap">
          <Code>{SIT_BIND}</Code>
          <Button size="xs" variant="light" leftSection={<LuCopy />} onClick={() => copy(SIT_BIND, 'Bind copied — paste it in the game console')}>Copy</Button>
        </Group>
        <Text size="xs" c="dimmed" mt={4}>Want another key? Change F9 in the command. Pressing twice within 20 seconds counts once.
          Only you can see your count; it restarts every Monday. Sits you press while this page is closed are counted the next time
          you connect console.log (as long as you haven't restarted the game since). Count off? Fix it with − and +.</Text>
      </Box>
      <Stack align="center" gap={6}>
        <Group gap="xs" wrap="nowrap">
          <ActionIcon variant="default" aria-label="One sit less" onClick={() => adjust(-1)} disabled={!sits}><LuMinus /></ActionIcon>
          <Title order={2} ff="heading" fz={44} lh={1}>{sits}</Title>
          <ActionIcon variant="default" aria-label="One sit more" onClick={() => adjust(1)}><LuPlus /></ActionIcon>
        </Group>
        <Text size="xs" c="dimmed" tt="uppercase">sits this week</Text>
        <Button size="xs" variant="subtle" color="gray" leftSection={<LuRotateCcw />} onClick={reset} disabled={!sits}>Reset</Button>
      </Stack>
    </Group>
  </Paper>;
}

// ─────────── Tray app pairing ───────────

function TrayTokenCard() {
  const [hasToken, setHasToken] = useState(false);
  const [token, setToken] = useState<string | null>(null); // plaintext, only right after generating
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  useEffect(() => { api('/member/console-token').then(r => setHasToken(!!r?.has_token)).catch(() => {}); }, []);
  const fail = (e: unknown) => setError(isUnauthorized(e) ? 'Session expired — log in again.' : (e as Error).message || 'Network error');
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const generate = () => run(async () => {
    const r = await api('/member/console-token', { method: 'POST' });
    setToken(r.token); setHasToken(true); setRevoked(false);
  });
  const revoke = () => run(async () => {
    await api('/member/console-token', { method: 'DELETE' });
    setToken(null); setHasToken(false); setRevoked(true);
  });
  const download = () => run(async () => {
    // Probe first (1 byte) so errors show inline instead of raw JSON, then let the browser do the real download.
    const res = await fetch('/api/member/download-tray-app', { credentials: 'include', headers: { Range: 'bytes=0-0' } });
    if (!res.ok) {
      if (res.status === 404) throw new ApiError("The tray app isn't available on the server yet. Tell a staff member.", 404);
      if (res.status === 401) throw new ApiError('Session expired — log in again.', 401);
      throw new ApiError(errorMessage(await res.text(), res.status), res.status);
    }
    res.body?.cancel();
    const link = document.createElement('a');
    link.href = '/api/member/download-tray-app';
    link.download = 'tray-app.exe';
    link.click();
  });
  return <Paper p="md" radius="md" mb="md">
    <Group justify="space-between" wrap="wrap" gap="sm">
      <Box maw={640}>
        <Text fw={700}>Tray app token</Text>
        <Text size="sm" c="dimmed">Pair the Phoenix tray app with your account. The token is shown once — paste it into the app. Generating a new one revokes the old one.</Text>
      </Box>
      <Group gap="xs">
        <Button variant="light" color="orange" leftSection={<LuDownload />} loading={busy} onClick={download}>Download tray app</Button>
        <Button color="orange" leftSection={<LuKeyRound />} loading={busy} onClick={generate}>{hasToken ? 'Regenerate token' : 'Generate token'}</Button>
        {hasToken && <Button variant="light" color="red" leftSection={<LuTrash2 />} loading={busy} onClick={revoke}>Revoke</Button>}
      </Group>
    </Group>
    <TrayStatus />
    {token && <Group gap="xs" mt="xs" wrap="nowrap">
      <Code>{token}</Code>
      <Button size="xs" variant="light" leftSection={<LuCopy />} onClick={() => copy(token, 'Token copied')}>Copy</Button>
    </Group>}
    {!hasToken && !revoked && <Text size="xs" c="dimmed" mt="xs">No token</Text>}
    {revoked && <Text size="xs" c="dimmed" mt="xs">Token revoked</Text>}
    {hasToken && !token && <Text size="xs" c="dimmed" mt="xs">A token is active (it can't be shown again).</Text>}
    {error && <Text size="sm" c="red" mt="xs" role="alert">{error}</Text>}
  </Paper>;
}

// ─────────── Connection ───────────

function ConnectionCard({ me, onChanged }: { me: Row; onChanged: () => void }) {
  const s = useAlerts();
  const live = s.status === 'live';
  const [showFallback, setShowFallback] = useState(false);
  return <Paper p="md" radius="md" mb="md">
    <Group justify="space-between" wrap="wrap" gap="sm">
      <Group gap="sm" wrap="nowrap" miw={0}>
        <Badge size="lg" variant="dot" color={live ? 'teal' : s.status === 'error' ? 'red' : 'gray'}>{s.statusText}</Badge>
        {s.fileName && <Text size="sm" c="dimmed" truncate>{s.fileName} · {s.lines.toLocaleString()} new lines read</Text>}
      </Group>
      <Group gap="xs">
        {live && <Button variant="default" leftSection={<LuSquare />} onClick={() => stopWatching()}>Stop</Button>}
        {canWatchFiles() && <Button variant="light" leftSection={<LuRefreshCw />} disabled={s.replaying}
          onClick={async () => {
            if (!await confirmAction({ title: 'Re-read the whole console.log?', message: 'Saves every scanner trip, turf alert and kill in the file for the stats — no sounds, nothing posted. Events already saved are not counted twice. Sits are skipped.', confirmLabel: 'Re-read' })) return;
            primeAudio(); rereadConsoleLog();
          }}>Re-read whole file</Button>}
        {s.report && <Button variant="subtle" leftSection={<LuHistory />} onClick={() => openReport()}>Last import report</Button>}
        <Button variant="light" leftSection={<LuPlay />} onClick={() => { primeAudio(); playAlert('scanner', 'Alerts are working'); }}>Test sound</Button>
      </Group>
    </Group>
    {!live && <Alert color="blue" variant="light" icon={<LuTriangleAlert />} mt="md">
      Use the Phoenix tray app to send game events. Download it in the Tray app token section below.
    </Alert>}
    {showFallback && !live && <Alert color="yellow" variant="light" icon={<LuTriangleAlert />} mt="md">
      <Group justify="space-between" wrap="wrap">
        <Box>
          <Text size="sm"><b>Advanced: browser console.log fallback</b></Text>
          <Text size="xs" c="dimmed" mt={4}>Use this only if the tray app isn't working. Both tray and browser active is not recommended — prefer the tray.</Text>
        </Box>
        <Button size="xs" leftSection={<LuFileText />} onClick={pickConsoleLog} disabled={!canWatchFiles()}>Open console.log</Button>
      </Group>
    </Alert>}
    {!live && <Button variant="subtle" size="xs" mt="md" onClick={() => setShowFallback(!showFallback)}>
      {showFallback ? 'Hide fallback' : 'Show fallback'}
    </Button>}
    {!canWatchFiles() && <Alert color="red" variant="light" icon={<LuTriangleAlert />} mt="md" title="This browser can't watch files">
      Open this page in <b>Google Chrome</b> or <b>Microsoft Edge</b> on your PC. Firefox, Safari and phones are not supported.
    </Alert>}
    <SimpleGrid cols={{ base: 1, sm: 2 }} mt="md" spacing="lg">
      <Box>
        <Text size="xs" c="dimmed" mb={6}>Volume</Text>
        <Slider value={s.settings.volume} onChange={volume => updateSettings({ volume })} label={v => `${v}%`} thumbLabel="Volume" />
      </Box>
      <Group gap="lg" align="flex-end">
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
          min={2} max={60} w={170} size="xs"
          value={s.settings.cooldownSec}
          onChange={v => updateSettings({ cooldownSec: Math.max(2, Number(v) || 10) })}
        />
      </Group>
    </SimpleGrid>
    <Box mt="md"><GameNameField key={me.game_name || ''} me={me} onChanged={onChanged} /></Box>
  </Paper>;
}

function ModuleSwitch({ module }: { module: AlertModule }) {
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
    <Text size="xs" c="dimmed" tt="uppercase" style={{ letterSpacing: 1 }}>Last alert</Text>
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

function ScannerTab() {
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
    <Text size="xs" c="dimmed" tt="uppercase" mb="sm" style={{ letterSpacing: 1 }}>Turf fights — kills involving the gang</Text>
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

function TerritoryTab() {
  const s = useAlerts();
  return <Stack>
    <Group justify="space-between">
      <Text c="dimmed" size="sm" maw={620}>Sounds a siren and announces which gang territory is being captured.</Text>
      <ModuleSwitch module="territory" />
    </Group>
    <LastAlert item={s.last.territory} empty="No captures yet — the next attack will show up here." />
    <TurfFights />
    <Paper p="md" radius="md" withBorder>
      <Text size="xs" c="dimmed" tt="uppercase" mb="sm" style={{ letterSpacing: 1 }}>Sound preview</Text>
      <Group gap="xs">
        {TERRITORIES.map(name => <Button key={name} size="xs" variant="default" leftSection={<LuVolume2 />}
          onClick={() => { primeAudio(); playAlert('territory', `${name} is being captured`); }}>{name}</Button>)}
      </Group>
    </Paper>
    <Text size="xs" c="dimmed">Reacts to <Code>Your gang territory Car Park is being captured!</Code> and <Code>TURF WAR started for Car Park!</Code></Text>
    <ModuleFeed module="territory" />
  </Stack>;
}

function PayoutsTab() {
  const s = useAlerts();
  const { round, settings } = s;
  const rate = clampTax(settings.taxRate);
  const total = roundTotal(round);
  const net = roundNet(round, rate);
  const paid = round.payouts.reduce((sum, p) => sum + p.amount, 0);
  const presets = ['0', '5', '10', '15', '20'];
  const hasRound = round.id != null || round.withdrawals.length > 0 || round.payouts.length > 0;
  const live = s.status === 'live';

  // The tray fills the round on the server; pull it in on open and every few seconds while the page is visible.
  useEffect(() => {
    syncPayoutRound();
    const timer = setInterval(() => { if (!document.hidden) syncPayoutRound(); }, 5000);
    return () => clearInterval(timer);
  }, []);

  const reset = async () => {
    if (await confirmAction({ title: 'Close the payout round?', message: 'Clears the collected money, the payout list and the copied /give.', danger: true, confirmLabel: 'Close' })) resetRound();
  };

  return <Stack>
    <Group justify="space-between">
      <Text c="dimmed" size="sm" maw={620}>Adds up what you withdraw from printers and bot racks, takes the tax cut and gives you one ready-to-paste <Code>/give</Code>.</Text>
      <ModuleSwitch module="payouts" />
    </Group>
    <Alert color="blue" variant="light" icon={<LuTriangleAlert />}>Withdrawals open a round automatically.</Alert>

    <Paper p="md" radius="md" withBorder>
      <Text size="xs" c="dimmed" tt="uppercase" mb="sm" style={{ letterSpacing: 1 }}>Tax cut — what the base keeps</Text>
      <Group gap="sm">
        <SegmentedControl
          data={presets.map(v => ({ value: v, label: `${v}%` }))}
          value={presets.includes(String(rate)) ? String(rate) : ''}
          onChange={v => updateSettings({ taxRate: Number(v) })}
        />
        <NumberInput aria-label="Custom tax rate" placeholder="Custom" suffix="%" min={0} max={100} w={110} allowDecimal={false}
          value={rate || ''} onChange={v => updateSettings({ taxRate: clampTax(Number(v) || 0) })} />
      </Group>
    </Paper>

    <Paper p="md" radius="md" withBorder>
      <Text size="xs" c="dimmed" tt="uppercase" style={{ letterSpacing: 1 }}>Collected this player</Text>
      <Title order={2} ff="heading" fz={44}>${total.toLocaleString()}</Title>
      <Text size="sm" c="dimmed">
        {round.withdrawals.length ? `${round.withdrawals.length} withdrawal${round.withdrawals.length === 1 ? '' : 's'}` : 'Nothing collected yet — withdraw from a printer or bot rack.'}
        {rate > 0 && total > 0 && ` · ${rate}% tax keeps $${taxCut(total, rate).toLocaleString()} → player gets $${net.toLocaleString()}`}
      </Text>
      {round.ignored && <Alert color="yellow" variant="light" mt="sm" role="alert">
        The tray saw you pay <b>${round.ignored.amount.toLocaleString()}</b> to {round.ignored.name} but it was not recorded:{' '}
        {round.ignored.reason === 'no-copy'
          ? 'press Copy /give first so the payment can be matched.'
          : <>it does not match the copied /give <b>${(round.ignored.expected ?? 0).toLocaleString()}</b>. Pay that exact amount, or press Copy /give again.</>}
      </Alert>}
      {round.copiedAmount && <Alert color="blue" variant="light" mt="sm">
        Waiting for you to pay <b>${round.copiedAmount.toLocaleString()}</b> in game — the payment gets matched automatically.
      </Alert>}
      <Group mt="md" gap="sm">
        <Code fz="md" px="sm" py={6}>/give {net}</Code>
        <Button leftSection={<LuCopy />} disabled={net <= 0} onClick={async () => {
          const cmd = await copyGive();
          copy(cmd, '/give command copied — now pay the player in game');
        }}>Copy /give</Button>
        {net <= 0 && <Text size="xs" c="dimmed">Withdraw from a printer or bot rack first — the /give appears here.</Text>}
        <Button variant="light" leftSection={<LuRefreshCw />} onClick={async () => {
          if (!await confirmAction({ title: 'Re-read entire console.log?', message: 'This saves your stats for this round but does not add withdrawals/payments again.', confirmLabel: 'Re-read' })) return;
          if (live) rereadConsoleLog(); else await requestPayoutReRead();
        }}>Re-read log</Button>
        <Button variant="default" leftSection={<LuRotateCcw />} onClick={reset} disabled={!hasRound}>Close round</Button>
      </Group>
    </Paper>

    <Paper p="md" radius="md" withBorder>
      <Group justify="space-between" mb="sm">
        <Text size="xs" c="dimmed" tt="uppercase" style={{ letterSpacing: 1 }}>Paid this round</Text>
        <Button size="xs" variant="light" leftSection={<LuCopy />} disabled={!round.payouts.length}
          onClick={() => copy(discordReport(round.payouts), 'Report copied — paste it in the payout channel')}>Copy for Discord</Button>
      </Group>
      {round.payouts.length
        ? <Stack gap={4}>
          {[...round.payouts].reverse().map(p => <Group key={p.ts} justify="space-between" wrap="nowrap">
            <Text size="sm"><Text span size="xs" c="dimmed" ff="monospace">{time(p.ts)}</Text> {p.name}</Text>
            <Text size="sm" fw={700}>${p.amount.toLocaleString()} <Text span size="xs" c="dimmed">({p.tax}% tax)</Text></Text>
          </Group>)}
          <Text size="sm" c="dimmed" mt={4}>{round.payouts.length} payout{round.payouts.length === 1 ? '' : 's'} · total ${paid.toLocaleString()}</Text>
        </Stack>
        : <Text size="sm" c="dimmed">No payouts recorded yet.</Text>}
    </Paper>
    <ModuleFeed module="payouts" />
  </Stack>;
}

const kindInfo: Record<string, { label: string; color: string }> = {
  scanner: { label: 'Scanner', color: 'cyan' }, territory: { label: 'Territory', color: 'lime' }, payout: { label: 'Payout', color: 'yellow' },
  raid: { label: 'Raid', color: 'red' },
};

/** What every member reported in the last 24 hours, merged the same way the bot posts it. */
function TeamTab() {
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

// ─────────── Guide ───────────

function Guide({ me, onDone }: { me: Row; onDone: () => void }) {
  const s = useAlerts();
  const [step, setStep] = useState(0);
  const steps: { label: string; body: React.ReactNode }[] = [
    {
      label: 'Set up the tray app (recommended)',
      body: <>
        <Text size="sm">Download the Phoenix tray app from the <b>Tray app token</b> section (below). Generate a token and paste it into the app when it asks.</Text>
        <Text size="sm" mt="xs">The tray app watches your game's console in the background and sends printer withdrawals and payouts to this page automatically.</Text>
        <Badge mt="sm" color="blue" variant="light">Works in any browser, on any PC</Badge>
      </>,
    },
    {
      label: 'Fallback: use your browser instead',
      body: <>
        <Text size="sm" c="dimmed" fw={600} mb="xs">Use this only if the tray app isn't working. This browser-based method is less reliable and can't track withdrawals automatically.</Text>
        <List size="sm" type="ordered" spacing={4}>
          <List.Item><b>Turn on the console log:</b> Click the button at the top to open your Garry's Mod console.log file.</List.Item>
          <List.Item>Your browser will track payouts and territory alerts from the file, but they won't be posted to Discord automatically.</List.Item>
          <List.Item>Pay players using the Payouts tab — copy the /give command, pay in game, and the amount gets recorded.</List.Item>
          <List.Item>Withdrawals must be entered manually — the tray app tracks them automatically.</List.Item>
        </List>
        <Alert color="yellow" variant="light" mt="sm" icon={<LuTriangleAlert />}>
          Both tray and browser active at the same time can cause double-counting. Prefer the tray app if possible.
        </Alert>
      </>,
    },
    {
      label: 'Test and pick your alerts',
      body: <List size="sm" type="ordered" spacing={4}>
        <List.Item>Press <b>Test sound</b> at the top and set the volume. Turn <b>Voice announcements</b> off if you only want beeps.</List.Item>
        <List.Item>Use the <b>Alerts on</b> switch in the Scanner, Territory and Payouts tabs to choose what you want.</List.Item>
        <List.Item>Leave <b>Post my alerts to Discord</b> on: the bot posts your alerts in the Order's alert channels. If other members see the same
          alert, it is still posted only once — check the <b>Team</b> tab.</List.Item>
      </List>,
    },
    {
      label: 'Save your in-game name (optional)',
      body: <>
        <Text size="sm">Type your name exactly as it appears in the kill feed and press <b>Save</b> (the field is in the box at the top).
          When someone trips a scanner, kills involving you or other members are logged so staff can see how the raid went.</Text>
        <Badge mt="sm" color={me.game_name ? 'teal' : 'yellow'} variant="light">{me.game_name ? `Saved: ${me.game_name}` : 'Not saved yet'}</Badge>
      </>,
    },
    {
      label: 'Do a payout round',
      body: <List size="sm" type="ordered" spacing={4}>
        <List.Item>In the <b>Payouts</b> tab pick the tax cut — the round opens with your first withdrawal.</List.Item>
        <List.Item>Withdraw a player's printers / bot racks in game — the money adds up automatically via the tray app.</List.Item>
        <List.Item>Press <b>Copy /give</b>, then pay that player in game with the copied amount.</List.Item>
        <List.Item>The payment is matched and the player lands in the paid list. Repeat for the next player.</List.Item>
        <List.Item>At the end press <b>Copy for Discord</b> and paste the report in the payout channel.</List.Item>
      </List>,
    },
  ];
  return <Paper p="lg" radius="md">
    <Stepper active={step} onStepClick={setStep} orientation="vertical" size="sm">
      {steps.map(st => <Stepper.Step key={st.label} label={st.label}>
        <Box pt={4} pb="md">{st.body}</Box>
      </Stepper.Step>)}
    </Stepper>
    <Group mt="md">
      <Button variant="default" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
      {step < steps.length - 1
        ? <Button onClick={() => setStep(step + 1)}>Next step</Button>
        : <Button onClick={onDone}>Done — go to alerts</Button>}
    </Group>
  </Paper>;
}

// ─────────── Page ───────────

const feedBadge: Record<FeedItem['module'], { label: string; color: string }> = {
  ...moduleInfo, raid: { label: 'Raid kill', color: 'red' }, sit: { label: 'Sit', color: 'violet' }, system: { label: 'System', color: 'gray' },
};

const ACTIVITY_KEY = 'po.alerts.activityOpen';
function activityOpen() {
  try { return localStorage.getItem(ACTIVITY_KEY) !== '0'; } catch { return true; }
}

function ActivityFeed() {
  const feed = useAlerts().feed;
  const [open, setOpen] = useState(activityOpen);
  const toggle = (v: string | null) => {
    setOpen(!!v);
    try { localStorage.setItem(ACTIVITY_KEY, v ? '1' : '0'); } catch { /* storage unavailable */ }
  };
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

export function AlertsPage({ me, onChanged }: { me: Row; onChanged: () => void }) {
  const s = useAlerts();
  const [tab, setTab] = useState<string | null>(s.status === 'live' ? 'scanner' : 'guide');
  return <>
    <PageHeader title="Game Alerts" subtitle="Base scanner, territory and payout alerts from your Garry's Mod console — right in your browser." />
    <ConnectionCard me={me} onChanged={onChanged} />
    {s.reportOpen && s.report && <ImportReportModal report={s.report} onClose={closeReport} />}
    <SitCounter />
    <TrayTokenCard />
    <Tabs value={tab} onChange={setTab} keepMounted={false}>
      <Tabs.List mb="md">
        <Tabs.Tab value="guide" leftSection={<LuBookOpen />}>Setup guide</Tabs.Tab>
        {(Object.keys(moduleInfo) as AlertModule[]).map(m => <Tabs.Tab key={m} value={m} leftSection={moduleInfo[m].icon}
          rightSection={!s.settings.enabled[m] && <Badge size="xs" color="gray" variant="light">off</Badge>}>{moduleInfo[m].label}</Tabs.Tab>)}
        <Tabs.Tab value="team" leftSection={<LuUsers />}>Team</Tabs.Tab>
        <Tabs.Tab value="events" leftSection={<LuHistory />}>Events</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="guide"><Guide me={me} onDone={() => setTab('scanner')} /></Tabs.Panel>
      <Tabs.Panel value="scanner"><ScannerTab /></Tabs.Panel>
      <Tabs.Panel value="territory"><TerritoryTab /></Tabs.Panel>
      <Tabs.Panel value="payouts"><PayoutsTab /></Tabs.Panel>
      <Tabs.Panel value="team"><TeamTab /></Tabs.Panel>
      <Tabs.Panel value="events"><EventsTab /></Tabs.Panel>
    </Tabs>
    <ActivityFeed />
  </>;
}
