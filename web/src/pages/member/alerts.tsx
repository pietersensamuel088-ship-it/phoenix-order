import React, { useEffect, useState } from 'react';
import {
  Accordion, ActionIcon, Alert, Anchor, Autocomplete, Badge, Box, Button, Code, Divider, Grid, Group, NumberInput, Paper, Popover, ScrollArea, SegmentedControl, Select, Slider,
  Stack, Switch, Table, Tabs, Text, TextInput, Title,
} from '@mantine/core';
import {
  LuCircleDollarSign, LuCircleHelp, LuCopy, LuDownload, LuFileText, LuHistory, LuKeyRound, LuTrash2, LuMapPin, LuMinus, LuPlay, LuPlus, LuRadar, LuRefreshCw, LuRotateCcw, LuSquare,
  LuSave, LuSettings, LuTriangleAlert, LuUserRound, LuUsers, LuVolume2,
} from 'react-icons/lu';
import { FormModal } from '../../components/common/blocks';
import { api, ApiError, errorMessage, isUnauthorized, Row } from '../../lib/api';
import { notify, confirmAction } from '../../app/ui';
import { AlertModule, SIT_BIND, TERRITORIES, clampTax, discordReport, paidTotal, roundNet, roundTotal, taxCut } from '../../components/alerts/engine';
import {
  FeedItem, ImportReport, Payee, adjustSits, closeReport, openReport, canWatchFiles, copyGive, deleteLedger, editLedger, loadGangNames, sendMark, deleteMark, matchMember, memberOf, owedTo, ownerOfRecord, withdrawalKeys, assignWithdrawal, unpaidOnClose, DELETED, loadMySits, syncPayoutRound, pickConsoleLog, resetMySits, playAlert, primeAudio, resetRound, rereadConsoleLog, requestPayoutReRead, stopWatching, updateSettings, setMyGameName, stripTags,
  useAlerts,
} from '../../components/alerts/store';
import { TrayStatus } from '../../components/alerts/tray-status';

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

// ─────────── Mutiny Staff (sit counter + event logs) ───────────

function MutinyStaffCard() {
  const sits = useAlerts().sits;
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => { loadMySits(); }, []);
  const reset = async () => {
    if (!await confirmAction({ title: 'Reset your sit counter?', message: 'Your count goes back to 0. It also resets by itself every Monday.', confirmLabel: 'Reset', danger: true })) return;
    try { await resetMySits(); notify.success('Sit counter reset'); } catch (e) { notify.error((e as Error).message); }
  };
  const adjust = async (delta: 1 | -1) => {
    try { await adjustSits(delta); } catch (e) { notify.error((e as Error).message); }
  };
  return <Paper p="sm" radius="md" h="100%" display="flex" style={{ flexDirection: 'column' }}>
    <Group justify="space-between" align="center" mb="xs">
      <Title order={5}>Mutiny Staff</Title>
      <ActionIcon variant="subtle" size="sm" aria-label="Help" onClick={() => setHelpOpen(true)}><LuCircleHelp /></ActionIcon>
    </Group>
    <Stack align="center" justify="center" gap="xs" style={{ flex: 1 }}>
      <Group gap="sm" justify="center" wrap="nowrap">
        <ActionIcon variant="default" size={40} radius="md" aria-label="One sit less" onClick={() => adjust(-1)} disabled={!sits}><LuMinus size={20} /></ActionIcon>
        <Title order={2} ff="heading" fz={64} lh={1}>{sits}</Title>
        <ActionIcon variant="default" size={40} radius="md" aria-label="One sit more" onClick={() => adjust(1)}><LuPlus size={20} /></ActionIcon>
      </Group>
      <Text size="xs" c="dimmed" tt="uppercase" ta="center" style={{ letterSpacing: 1 }}>sits this week</Text>
      <Button size="xs" variant="subtle" color="gray" leftSection={<LuRotateCcw />} onClick={reset} disabled={!sits}>Reset</Button>
    </Stack>
    {helpOpen && <FormModal title="Sit counter help" close={() => setHelpOpen(false)}>
      <Stack gap="xs">
        <Text size="sm" c="dimmed">Paste this once in your Garry's Mod console (open it with <Code>~</Code>), then press <b>F9</b> every time you take a sit.
          It only writes a note in your own console — nothing is sent in game — and the sit is added to your staff stats.</Text>
        <Group gap="xs" wrap="nowrap">
          <Code>{SIT_BIND}</Code>
          <Button size="xs" variant="light" leftSection={<LuCopy />} onClick={() => copy(SIT_BIND, 'Bind copied — paste it in the game console')}>Copy</Button>
        </Group>
        <Text size="xs" c="dimmed">Want another key? Change F9 in the command. Pressing twice within 20 seconds counts once.
          Only you can see your count; it restarts every Monday. Sits you press while this page is closed are counted the next time
          you connect console.log (as long as you haven't restarted the game since). Count off? Fix it with − and +.</Text>
      </Stack>
    </FormModal>}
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
  return <Box>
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
    {token && <Group gap="xs" mt="xs" wrap="nowrap">
      <Code>{token}</Code>
      <Button size="xs" variant="light" leftSection={<LuCopy />} onClick={() => copy(token, 'Token copied')}>Copy</Button>
    </Group>}
    {!hasToken && !revoked && <Text size="xs" c="dimmed" mt="xs">No token</Text>}
    {revoked && <Text size="xs" c="dimmed" mt="xs">Token revoked</Text>}
    {hasToken && !token && <Text size="xs" c="dimmed" mt="xs">A token is active (it can't be shown again).</Text>}
    {error && <Text size="sm" c="red" mt="xs" role="alert">{error}</Text>}
  </Box>;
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

/** Person header line: name and tax editable in place (saved on blur), owed read-only, settle + copy buttons act on this person. */
function LedgerRow({ p, rate, sent }: { p: Payee; rate: number; sent?: string }) {
  const [name, setName] = useState(p.name);
  const [tax, setTax] = useState<number | string>(p.tax ?? rate);
  const [part, setPart] = useState<number | string>('');
  const owed = Math.floor(owedTo(p.name));
  return <Group gap="xs" wrap="wrap">
    <TextInput size="xs" aria-label={`Name of ${p.name}`} value={name} onChange={e => setName(e.currentTarget.value)}
      onBlur={() => name.trim() && name.trim() !== p.name ? !editLedger(p.name, { name }) && setName(p.name) : setName(p.name)} w={160} />
    <Text size="sm" fw={700}>{`Owed $${owed.toLocaleString()}`}</Text>
    <NumberInput size="xs" aria-label={`Tax of ${p.name}`} suffix="%" min={0} max={100} allowDecimal={false} w={70} value={tax}
      onChange={setTax} onBlur={() => Number(tax) !== (p.tax ?? rate) && editLedger(p.name, { tax: Number(tax) || 0 })} />
    <Badge size="sm" variant="light" color={p.status === 'paid' ? 'green' : p.status === 'iou' ? 'orange' : 'yellow'}>{p.status}</Badge>
    <Button size="compact-xs" color="green" aria-label={`Mark paid ${p.name}`} disabled={sent === 'busy'} onClick={() => sendMark('paid', p.name)}>Mark paid</Button>
    <NumberInput size="xs" aria-label={`Partial amount of ${p.name}`} placeholder="Partial $" prefix="$" min={0} allowDecimal={false} w={100} value={part} onChange={setPart} />
    <Button size="compact-xs" variant="light" aria-label={`Partial ${p.name}`} disabled={!Number(part) || sent === 'busy'} onClick={async () => { if (await sendMark('partial', p.name, Number(part))) setPart(''); }}>Partial</Button>
    <Button size="compact-xs" variant="light" color="orange" aria-label={`IOU ${p.name}`} disabled={sent === 'busy'} onClick={() => sendMark('iou', p.name)}>IOU</Button>
    {sent && <Badge size="sm" variant="outline" color={sent === 'failed' ? 'red' : 'teal'}>{sent === 'busy' ? 'sending…' : sent === 'failed' ? 'not sent' : 'sent'}</Badge>}
    <Button size="compact-xs" leftSection={<LuCopy />} aria-label={`Copy /give ${p.name}`} disabled={owed <= 0} onClick={async () => copy(await copyGive(owed, p.name), '/give command copied — now pay the player in game')}>Copy /give {owed}</Button>
    <ActionIcon size="sm" variant="subtle" color="red" aria-label={`Delete ${p.name}`} onClick={() => deleteLedger(p.name)}><LuTrash2 /></ActionIcon>
  </Group>;
}

/** Status badge + searchable select over the whole roster. An UNMATCHED badge is a button that opens the select. */
function MatchField({ label, ok, text, value, data, onPick }: { label: string; ok: boolean; text: string; value: string | null; data: { value: string; label: string }[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return <Group gap="xs" wrap="nowrap">
    <Badge size="sm" variant={ok ? 'light' : 'filled'} color={ok ? 'teal' : 'red'} component={ok ? 'div' : 'button'} style={ok ? undefined : { cursor: 'pointer' }}
      onClick={ok ? undefined : () => setOpen(true)}>{text}</Badge>
    <Select size="xs" aria-label={label} placeholder="Match to member" data={data} value={value} searchable clearable w={240}
      dropdownOpened={open} onDropdownOpen={() => setOpen(true)} onDropdownClose={() => setOpen(false)} onChange={v => onPick(v ?? '')} />
  </Group>;
}

/** One withdrawal: when, where from, how much, who it counts for (change the name to move its money), tax of that person. */
function RecordRow({ k, w, owner, data, tax }: { k: string; w: { ts: number; amount: number; src: string }; owner: string; data: string[]; tax: number }) {
  const [who, setWho] = useState(owner);
  const commit = (n: string) => { if (n.trim().toLowerCase() !== owner.trim().toLowerCase()) assignWithdrawal(k, n); };
  return <Group gap="xs" wrap="nowrap" pl="sm">
    <Text span size="xs" c="dimmed" ff="monospace">{time(w.ts)}</Text>
    <Badge size="xs" variant="light" color="gray">{w.src}</Badge>
    <Text size="sm">{`$${w.amount.toLocaleString()} → ${owner || 'Unassigned'}`}</Text>
    <Text size="xs" c="dimmed">{tax}% tax</Text>
    <Autocomplete size="xs" aria-label={`Assign $${w.amount.toLocaleString()} withdrawal at ${time(w.ts)}`} placeholder="Unassigned" data={data} value={who}
      onChange={setWho} onOptionSubmit={commit} onBlur={() => commit(who)} style={{ flex: 1 }} />
    <ActionIcon size="sm" variant="subtle" color="red" aria-label={`Delete $${w.amount.toLocaleString()} withdrawal at ${time(w.ts)}`} onClick={() => assignWithdrawal(k, DELETED)}><LuTrash2 /></ActionIcon>
  </Group>;
}

function PayoutsTab() {
  const s = useAlerts();
  const { round, settings } = s;
  const rate = clampTax(settings.taxRate);
  const total = roundTotal(round);
  const net = roundNet(round, rate);
  const ledger = Object.values(s.ledger);
  // typed via !loground first, then this ledger, then every known game name
  const all = [...s.typed, ...ledger.map(p => p.name), ...s.names];
  const names = all.filter((n, i) => all.findIndex(m => m.toLowerCase() === n.toLowerCase()) === i);
  const nameOf = (id?: string) => id ? s.roster.find(r => r.id === id)?.name ?? id : undefined;
  // every roster member, not only those with an in-game name set
  const members = s.roster.map(r => ({ value: r.id, label: `${r.name}${r.rank ? ` · ${r.rank}` : ''}${r.game ? ` · ${r.game}` : ''}` }));
  const rest = (p: Payee) => p.owed - p.paid;
  const paid = paidTotal(round.payouts);
  const presets = ['0', '5', '10', '15', '20'];
  const hasRound = round.id != null || round.withdrawals.length > 0 || round.payouts.length > 0;
  const live = s.status === 'live';

  // The tray fills the round on the server; pull it in on open and every few seconds while the page is visible.
  useEffect(() => {
    syncPayoutRound();
    loadGangNames();  // suggestions without watching a log
    const timer = setInterval(() => { if (!document.hidden) syncPayoutRound(); }, 5000);
    return () => clearInterval(timer);
  }, []);

  // every withdrawal is a record; groups by person, Unassigned first, then every ledger line (IOU carry has no records)
  const keys = withdrawalKeys(round);
  const recs = round.withdrawals.map((w, i) => ({ w, k: keys[i], owner: ownerOfRecord(keys[i], w.ts) })).filter(r => r.owner !== DELETED);
  const groups = new Map<string, { name: string; recs: typeof recs }>();
  const group = (n: string) => groups.get(n.trim().toLowerCase()) ?? (groups.set(n.trim().toLowerCase(), { name: n.trim(), recs: [] }).get(n.trim().toLowerCase())!);
  if (recs.some(r => !r.owner.trim())) group('');
  ledger.forEach(p => group(p.name));
  recs.forEach(r => group(r.owner).recs.push(r));

  const reset = async () => {
    const lost = unpaidOnClose();
    const message = 'Clears the collected money, the withdrawal records, the paid/unpaid lists and the copied /give. Only IOU and partial balances carry over.'
      + (lost > 0 ? ` $${lost.toLocaleString()} is unpaid or unassigned and will be LOST — mark it IOU or partial first to keep it.` : '');
    if (await confirmAction({ title: 'Close the payout round?', message, danger: true, confirmLabel: 'Close' })) resetRound();
  };

  return <Stack gap="xs">
    <Box>
      <Text size="xs" c="dimmed" tt="uppercase" mb={4} style={{ letterSpacing: 1 }}>Tax cut — what the base keeps</Text>
      <Group gap="xs">
        <SegmentedControl
          size="xs"
          data={presets.map(v => ({ value: v, label: `${v}%` }))}
          value={presets.includes(String(rate)) ? String(rate) : ''}
          onChange={v => updateSettings({ taxRate: Number(v) })}
        />
        <NumberInput size="xs" aria-label="Custom tax rate" placeholder="Custom" suffix="%" min={0} max={100} w={90} allowDecimal={false}
          value={rate || ''} onChange={v => updateSettings({ taxRate: clampTax(Number(v) || 0) })} />
      </Group>
    </Box>
    <Divider />

    <Box>
      <Text size="xs" c="dimmed" tt="uppercase" style={{ letterSpacing: 1 }}>Collected this player</Text>
      <Title order={2} ff="heading" fz={30} lh={1.1}>${total.toLocaleString()}</Title>
      <Text size="xs" c="dimmed">
        {round.withdrawals.length > 0 && `${round.withdrawals.length} withdrawal${round.withdrawals.length === 1 ? '' : 's'}`}
        {rate > 0 && total > 0 && ` · ${rate}% tax keeps $${taxCut(total, rate).toLocaleString()} → player gets $${net.toLocaleString()}`}
      </Text>
      {round.ignored && <Alert color="yellow" variant="light" mt="sm" role="alert">
        Saw you pay <b>${round.ignored.amount.toLocaleString()}</b> to {round.ignored.name}, but nobody in this round matches that name.
        Add or rename the person (any amount near what they are owed settles it, /give or donation box).
      </Alert>}
      {round.copiedAmount && <Alert color="blue" variant="light" mt="sm">
        Waiting for you to pay <b>${round.copiedAmount.toLocaleString()}</b> in game — the payment gets matched automatically.
      </Alert>}
      <Group mt="xs" gap="xs">
        <Button size="xs" variant="light" leftSection={<LuRefreshCw />} onClick={async () => {
          if (!await confirmAction({ title: 'Re-read entire console.log?', message: 'This saves your stats for this round but does not add withdrawals/payments again.', confirmLabel: 'Re-read' })) return;
          if (live) rereadConsoleLog(); else await requestPayoutReRead();
        }}>Re-read log</Button>
        <Button size="xs" variant="default" leftSection={<LuRotateCcw />} onClick={reset} disabled={!hasRound}>Close round</Button>
      </Group>
    </Box>
    <Divider />

    <Box>
      <Text size="xs" c="dimmed" tt="uppercase" mb={4} style={{ letterSpacing: 1 }}>Withdrawals</Text>
      {groups.size
        ? <Stack gap="xs">{[...groups.values()].map(g => {
          const line = s.ledger[g.name.toLowerCase()];
          const total = g.recs.reduce((sum, r) => sum + r.w.amount, 0);
          const link = memberOf(g.name), member = !!link || !!s.people[stripTags(g.name).toLowerCase()] || s.names.some(n => n.toLowerCase() === stripTags(g.name).toLowerCase());
          const p: Payee = line ?? { name: g.name, owed: 0, paid: 0, carry: 0, collected: 0, status: 'unpaid' };
          return <Box key={g.name.toLowerCase()}>
            <Group gap="xs">
              <Text fw={700}>{g.name || 'Unassigned'}</Text>
              {g.name
                ? <MatchField label={`Match ${g.name} to member`} ok={member} text={member ? 'member' : 'UNMATCHED'} value={link ?? null} data={members} onPick={id => matchMember(g.name, id)} />
                : <MatchField label="Match Unassigned to member" ok={false} text="UNMATCHED" value={null} data={members}
                  onPick={id => { const r = s.roster.find(x => x.id === id); if (!r) return; const to = r.game || r.name; matchMember(to, id); g.recs.forEach(x => assignWithdrawal(x.k, to)); }} />}
              {link && <Text size="xs" c="dimmed">Matched: {nameOf(link)}</Text>}
              <Text size="xs" c="dimmed">{`${g.recs.length} withdrawal${g.recs.length === 1 ? '' : 's'} · total $${total.toLocaleString()}`}</Text>
            </Group>
            {g.name && <LedgerRow key={`${p.name}:${p.owed}:${p.tax}`} p={p} rate={rate} sent={s.sent[g.name.toLowerCase()]} />}
            <Stack gap={2} mt={2}>{g.recs.map(r => <RecordRow key={`${r.k}:${r.owner}`} k={r.k} w={r.w} owner={r.owner} data={names} tax={s.ledger[r.owner.toLowerCase()]?.tax ?? rate} />)}</Stack>
          </Box>;
        })}</Stack>
        : <Text size="sm" c="dimmed">No members marked yet.</Text>}
      {ledger.length > 0 && <Group mt="xs" gap="xs" align="flex-start">
        {(['Unpaid', 'Paid'] as const).map(label => {
          // the selected payee's money still being collected counts as unpaid too
          const left = (p: Payee) => p.name.trim().toLowerCase() === s.payee.trim().toLowerCase() ? owedTo(p.name) : p.status === 'paid' ? 0 : rest(p);
          const rows = label === 'Paid' ? ledger.filter(p => p.status === 'paid') : ledger.filter(p => p.status !== 'paid' || left(p) > 0);
          return <Box key={label} style={{ flex: 1 }}>
            <Text size="xs" c="dimmed" tt="uppercase">{label}</Text>
            <Group gap={4}>{rows.map(p => <Badge key={p.name} size="sm" color={label === 'Paid' ? 'green' : 'orange'} variant="light">
              {p.name}: ${(label === 'Paid' ? p.paid : left(p)).toLocaleString()}</Badge>)}</Group>
          </Box>;
        })}
      </Group>}
    </Box>
    <Divider />

    <Box>
      <Group justify="space-between" mb={4}>
        <Text size="xs" c="dimmed" tt="uppercase" style={{ letterSpacing: 1 }}>Paid this round</Text>
        <Button size="xs" variant="light" leftSection={<LuCopy />} disabled={!round.payouts.length}
          onClick={() => copy(discordReport(round.payouts), 'Report copied — paste it in the payout channel')}>Copy for Discord</Button>
      </Group>
      {round.payouts.length
        ? <Stack gap={4}>
          {[...round.payouts].reverse().map(p => <Group key={p.id ?? p.ts} justify="space-between" wrap="nowrap">
            <Text size="sm"><Text span size="xs" c="dimmed" ff="monospace">{time(p.ts)}</Text> {p.name}</Text>
            <Group gap={6} wrap="nowrap">
              {p.kind && <Badge size="xs" variant="light" color={p.kind === 'paid' ? 'green' : p.kind === 'iou' ? 'orange' : 'yellow'}>{p.kind.toUpperCase()}</Badge>}
              <Text size="sm" fw={700}>${p.amount.toLocaleString()} <Text span size="xs" c="dimmed">({p.tax}% tax)</Text></Text>
              {p.id != null && <ActionIcon size="sm" variant="subtle" color="red" aria-label={`Undo entry ${p.id}`} onClick={() => deleteMark(p.id!)}><LuTrash2 /></ActionIcon>}
            </Group>
          </Group>)}
          <Text size="sm" c="dimmed" mt={4}>{round.payouts.length} payout{round.payouts.length === 1 ? '' : 's'} · total ${paid.toLocaleString()}</Text>
        </Stack>
        : <Text size="sm" c="dimmed">No payouts recorded yet.</Text>}
    </Box>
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

function SettingsMenu({ me, onChanged }: { me: Row; onChanged: () => void }) {
  const s = useAlerts();
  const live = s.status === 'live';
  return <Popover width={360} position="bottom-end" trapFocus withArrow shadow="md">
    <Popover.Target><ActionIcon variant="default" size="lg" aria-label="Alert settings"><LuSettings /></ActionIcon></Popover.Target>
    <Popover.Dropdown>
      <Box mah="75vh" style={{ overflowY: "auto" }}>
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
