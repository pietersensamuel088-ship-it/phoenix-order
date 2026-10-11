import { useEffect, useState } from 'react';
import { ActionIcon, Alert, Autocomplete, Badge, Box, Button, Divider, Group, NumberInput, SegmentedControl, Select, Stack, Text, TextInput, Title } from '@mantine/core';
import { LuCopy, LuTrash2, LuRefreshCw, LuRotateCcw } from 'react-icons/lu';
import { confirmAction } from '../../app/ui';
import { clampTax, discordReport, paidTotal, roundNet, roundTotal, taxCut } from './engine';
import { Payee, copyGive, deleteLedger, editLedger, loadGangNames, sendMark, deleteMark, matchMember, memberOf, owedTo, ownerOfRecord, withdrawalKeys, assignWithdrawal, unpaidOnClose, DELETED, syncPayoutRound, resetRound, rereadConsoleLog, requestPayoutReRead, updateSettings, stripTags, useAlerts } from './store';
import { copy, time } from './common';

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
      onChange={setWho} onOptionSubmit={commit} onBlur={() => commit(who)} className="u-flex-1" />
    <ActionIcon size="sm" variant="subtle" color="red" aria-label={`Delete $${w.amount.toLocaleString()} withdrawal at ${time(w.ts)}`} onClick={() => assignWithdrawal(k, DELETED)}><LuTrash2 /></ActionIcon>
  </Group>;
}

export function PayoutsTab() {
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
      <Text size="xs" c="dimmed" tt="uppercase" mb={4} className="u-letter-spacing-1px">Tax cut — what the base keeps</Text>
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
      <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">Collected this player</Text>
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
      <Text size="xs" c="dimmed" tt="uppercase" mb={4} className="u-letter-spacing-1px">Withdrawals</Text>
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
          return <Box key={label} className="u-flex-1">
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
        <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">Paid this round</Text>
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
