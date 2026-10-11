import React, { useEffect, useMemo, useState } from 'react';
import { ActionIcon, Badge, Box, Button, Checkbox, Divider, Group, Modal, NumberInput, Paper, Radio, Stack, Switch, Table, Text, TextInput } from '@mantine/core';
import { LuTrash2 } from 'react-icons/lu';
import { api, Row } from './lib/api';
import { MultiSelect, Select } from './components/common/select';
import { confirmAction, notify } from './app/ui';
import { Eyebrow } from './components/common/blocks';
import { mentionOptions, mentionsFrom } from './components/discord/discord';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((label, i) => ({ value: String(i), label }));
const UNITS = [{ value: 'weeks', label: 'weeks' }, { value: 'days', label: 'days' }];
const AUDIENCES = [{ value: 'everyone', label: 'Everyone' }, { value: 'officers', label: 'Officers' }];

const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

const offsetMinutes = (at: number, tz: string) => {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(at).find(p => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = /([+-])(\d\d):(\d\d)/.exec(name);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
};

// Next date (>= from) in tz that falls on weekday (0=Mon, backend convention) at HH:MM tz-local time.
export function meetingInstant(weekday: number, time: string, tz: string, from = new Date()): Date {
  const [y, mo, d] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(from).split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const ahead = (weekday + 1 - new Date(Date.UTC(y, mo - 1, d)).getUTCDay() + 7) % 7; // JS 0=Sun -> Mon=1
  const guess = Date.UTC(y, mo - 1, d + ahead, h, mi);
  return new Date(guess - offsetMinutes(guess, tz) * 60000);
}

// "Fri 17:00 (GMT-4)"
export function formatMeetingTime(instant: Date, tz: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset' }).formatToParts(instant).map(x => [x.type, x.value]));
  return `${p.weekday} ${p.hour}:${p.minute} (${p.timeZoneName})`;
}

const localHour = (instant: Date, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instant).map(x => [x.type, x.value]));
  return Number(p.hour) + Number(p.minute) / 60;
};

// Settings cards: weekly meeting time, one-off custom meetings, and a test reminder DM.
export function MeetingCard() {
  const [cfg, setCfg] = useState<Row>();
  const [weekday, setWeekday] = useState('4'), [time, setTime] = useState('23:00'), [minutes, setMinutes] = useState<number | string>(60);
  const [every, setEvery] = useState<number | string>(1), [unit, setUnit] = useState('weeks'), [anchor, setAnchor] = useState(''), [dm, setDm] = useState(true);
  const [skipping, setSkipping] = useState<string>(), [skipDm, setSkipDm] = useState(false);
  const [custom, setCustom] = useState<Row[]>([]);
  const [title, setTitle] = useState(''), [when, setWhen] = useState(''), [audience, setAudience] = useState('everyone');
  const [mode, setMode] = useState('me'), [picked, setPicked] = useState<string[]>([]);
  const [roles, setRoles] = useState<Row[]>([]), [members, setMembers] = useState<Row[]>([]);
  const [busy, setBusy] = useState(''), [testResult, setTestResult] = useState<string>();
  const fail = (e: any) => notify.error(e.message);

  const loadCustom = () => api('/meeting/custom').then(setCustom).catch(fail);
  const loadSettings = () => api('/meeting/settings').then((v: Row) => {
    setCfg(v); setWeekday(String(v.weekday)); setTime(v.time); setMinutes(v.reminder_minutes);
    setEvery(v.every ?? 1); setUnit(v.unit ?? 'weeks'); setAnchor(v.anchor ?? ''); setDm(v.dm_reminders !== false);
  }).catch(fail);
  useEffect(() => {
    loadSettings();
    loadCustom();
    api('/discord-roles').then(setRoles).catch(() => {});
    api('/members').then(setMembers).catch(() => {});
  }, []);
  const options = useMemo(() => mentionOptions(roles, members).filter(o => o.value !== 'everyone' && o.value !== 'here'), [roles, members]);

  const mins = Number(minutes);
  const minsOk = Number.isInteger(mins) && mins >= 5 && mins <= 1440;
  const upcoming: Row[] = cfg?.upcoming ?? [];
  const n = Number(every);
  const everyOk = Number.isInteger(n) && n >= 1 && n <= 365;
  const weekly = everyOk && n === 1 && unit === 'weeks';
  const anchorOk = weekly || Boolean(anchor);
  // Not weekly: the weekday follows the first meeting date (Mon = 0).
  const effWeekday = weekly || !anchor ? Number(weekday) : (new Date(`${anchor}T00:00:00Z`).getUTCDay() + 6) % 7;
  const dirty = cfg && (effWeekday !== cfg.weekday || time !== cfg.time || mins !== cfg.reminder_minutes || n !== cfg.every || unit !== cfg.unit || dm !== (cfg.dm_reminders !== false) || (!weekly && anchor !== (cfg.anchor ?? '')));
  const saveWeekly = async () => {
    setBusy('weekly');
    try {
      await api('/meeting/settings', { method: 'PUT', body: JSON.stringify({ weekday: effWeekday, time, reminder_minutes: mins, timezone: cfg?.timezone, every: n, unit, dm_reminders: dm, ...(weekly ? {} : { anchor }) }) });
      notify.success('Meeting schedule saved.');
      await loadSettings();
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };
  const skip = async () => {
    if (!skipping) return;
    setBusy('skip');
    try {
      await api('/meeting/skip', { method: 'POST', body: JSON.stringify({ date: skipping, notify: skipDm }) });
      notify.success(`Meeting on ${skipping} skipped.`);
      setSkipping(undefined); setSkipDm(false);
      await loadSettings();
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };
  const unskip = async (date: string) => {
    setBusy(`unskip-${date}`);
    try { await api(`/meeting/skip/${date}`, { method: 'DELETE' }); await loadSettings(); } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  const create = async () => {
    setBusy('create');
    try {
      await api('/meeting/custom', { method: 'POST', body: JSON.stringify({ title, scheduled_at: new Date(when).toISOString(), audience }) });
      setTitle(''); setWhen('');
      notify.success('Custom meeting created.');
      await loadCustom();
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };
  const remove = async (m: Row) => {
    if (!await confirmAction({ title: `Delete "${m.title}"?`, message: 'No reminder will be sent for it.', confirmLabel: 'Delete', danger: true })) return;
    try { await api(`/meeting/custom/${m.id}`, { method: 'DELETE' }); await loadCustom(); } catch (e: any) { fail(e); }
  };

  const targets = mentionsFrom(picked);
  const canSend = mode === 'me' || picked.length > 0;
  const sendTest = async () => {
    if (!await confirmAction({ title: 'Send test DM?', message: mode === 'me' ? 'A "TEST:" reminder is sent to you.' : `A "TEST:" reminder is sent to ${picked.length} selected role(s)/member(s).`, confirmLabel: 'Send' })) return;
    setBusy('test'); setTestResult(undefined);
    try {
      const { action_id } = await api('/meeting/send-test-dm', { method: 'POST', body: JSON.stringify({ mode: mode === 'me' ? 'me' : 'targets', user_ids: targets.users, role_ids: targets.roles }) });
      for (let i = 0; i < 15; i++) {
        await new Promise(r => setTimeout(r, 2000));
        try {
          const a = await api(`/actions/${action_id}`);
          if (a.status === 'completed') { setTestResult(`Sent ${a.result?.sent ?? 0}, failed ${a.result?.failed ?? 0}.`); return; }
          if (a.status === 'failed') { notify.error(`Test DM failed: ${a.error}`); return; }
        } catch { /* keep waiting */ }
      }
      notify.info('Queued. The bot will send it as soon as it is online.');
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  const instant = useMemo(() => time ? meetingInstant(effWeekday, time, cfg?.timezone || 'Africa/Johannesburg') : undefined, [effWeekday, time, cfg?.timezone]);

  return <>
  <Paper p="lg" radius="md">
    <Stack gap="md">
      <Eyebrow>Meetings</Eyebrow>
      <Group gap="xs" align="flex-end">
        <NumberInput label="Every" min={1} max={365} allowDecimal={false} w={90} value={every} onChange={setEvery} />
        <Select label="Unit" value={unit} onChange={setUnit} options={UNITS} w={110} />
        {weekly
          ? <Select label="Weekday" value={weekday} onChange={setWeekday} options={DAYS} w={160} />
          : <TextInput label="First meeting" type="date" value={anchor} onChange={e => setAnchor(e.currentTarget.value)} w={170} />}
        <TextInput label="Time" type="time" value={time} onChange={e => setTime(e.currentTarget.value)} w={120} />
        <NumberInput label="Remind (minutes before)" min={5} max={1440} allowDecimal={false} w={190} value={minutes} onChange={setMinutes} />
        <Button color="ember" loading={busy === 'weekly'} disabled={!dirty || !time || !minsOk || !everyOk || !anchorOk} onClick={saveWeekly}>Save</Button>
      </Group>
      <Switch label="DM reminders" description="Off: the bot sends no reminder DMs for the meeting." checked={dm} onChange={e => setDm(e.currentTarget.checked)} />
      {instant && <Text size="sm">Your time: <b>{formatMeetingTime(instant, LOCAL_TZ)}</b> ({LOCAL_TZ})</Text>}
      {instant && <TimezoneChart instant={instant} />}

      {upcoming.length > 0 && <Table>
        <Table.Thead><Table.Tr><Table.Th>Upcoming meetings</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>{upcoming.map((u: Row) => <Table.Tr key={u.date} opacity={u.skipped ? 0.6 : 1}>
          <Table.Td>{u.date} {u.skipped && <Badge size="xs" variant="light" color="gray">skipped</Badge>}</Table.Td>
          <Table.Td>{u.skipped
            ? <Button size="xs" variant="default" loading={busy === `unskip-${u.date}`} onClick={() => unskip(u.date)}>Unskip</Button>
            : <Button size="xs" variant="default" onClick={() => { setSkipDm(false); setSkipping(u.date); }}>Skip</Button>}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>}
      <Modal opened={Boolean(skipping)} onClose={() => setSkipping(undefined)} title={`Skip the meeting on ${skipping}?`}>
        <Stack gap="md">
          <Text size="sm">No reminder is sent and forms stay closed for that day. Unskip any time.</Text>
          <Checkbox label="Send a DM to everyone about this skip?" checked={skipDm} onChange={e => setSkipDm(e.currentTarget.checked)} />
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setSkipping(undefined)}>Cancel</Button>
            <Button color="ember" loading={busy === 'skip'} onClick={skip}>Skip meeting</Button>
          </Group>
        </Stack>
      </Modal>

      <Divider />
      <Eyebrow>Test DM</Eyebrow>
      <Radio.Group value={mode} onChange={setMode}>
        <Group gap="md"><Radio value="me" label="DM me" /><Radio value="selected" label="DM selected" /></Group>
      </Radio.Group>
      {mode === 'selected' && <MultiSelect showLabel label="Roles and members" placeholder="Pick roles or members" options={options} value={picked} onChange={setPicked} />}
      <Group gap="xs">
        <Button color="ember" loading={busy === 'test'} disabled={!canSend} onClick={sendTest}>Send test DM</Button>
        {testResult && <Text size="sm">{testResult}</Text>}
      </Group>
    </Stack>
  </Paper>

  <Paper p="lg" radius="md">
    <Stack gap="md">
      <Eyebrow>Custom meetings</Eyebrow>
      <Group gap="xs" align="flex-end">
        <TextInput label="Title" value={title} maxLength={200} onChange={e => setTitle(e.currentTarget.value)} w={220} />
        <TextInput label="When (your local time)" type="datetime-local" value={when} onChange={e => setWhen(e.currentTarget.value)} />
        <Select label="Audience" value={audience} onChange={setAudience} options={AUDIENCES} w={150} />
        <Button color="ember" loading={busy === 'create'} disabled={!title.trim() || !when} onClick={create}>Create</Button>
      </Group>
      {custom.length > 0 && <Table>
        <Table.Thead><Table.Tr><Table.Th>Title</Table.Th><Table.Th>When</Table.Th><Table.Th>Audience</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>{custom.map(m => <Table.Tr key={m.id} opacity={m.past ? 0.6 : 1}>
          <Table.Td>{m.title}</Table.Td>
          <Table.Td>{new Date(m.scheduled_at).toLocaleString()} {m.past && <Badge size="xs" variant="light" color="gray">past</Badge>}</Table.Td>
          <Table.Td>{m.audience}</Table.Td>
          <Table.Td><ActionIcon variant="subtle" color="red" onClick={() => remove(m)} aria-label={`Delete ${m.title}`}><LuTrash2 /></ActionIcon></Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>}
    </Stack>
  </Paper>
  </>;
}

const ZONES = ['Africa/Lagos', 'Africa/Johannesburg', 'Australia/Sydney', 'America/New_York', 'America/Los_Angeles', LOCAL_TZ];

// 24h strip per zone: good hours (08-23) tinted, 2h meeting slot in ember.
function TimezoneChart({ instant }: { instant: Date }) {
  return <Stack gap={6}>
    {[...new Set(ZONES)].map(tz => {
      const start = localHour(instant, tz), end = start + 2;
      const slot = (left: number, width: number) => <Box pos="absolute" top={0} bottom={0} style={{ left: `${left / 24 * 100}%`, width: `${width / 24 * 100}%`, background: 'var(--mantine-color-ember-filled)', borderRadius: 3 }} />;
      return <Group key={tz} gap="xs" wrap="nowrap">
        <Text size="xs" w={150} style={{ flexShrink: 0 }}>{tz === LOCAL_TZ ? `${tz} (you)` : tz}</Text>
        <Box pos="relative" h={18} style={{ flex: 1, borderRadius: 3, background: 'linear-gradient(to right, transparent 33.33%, rgba(255,255,255,0.08) 33.33%, rgba(255,255,255,0.08) 95.83%, transparent 95.83%)', border: '1px solid rgba(255,255,255,0.12)' }}>
          {slot(start, Math.min(2, 24 - start))}
          {end > 24 && slot(0, end - 24)}
        </Box>
        <Text size="xs" w={150} style={{ flexShrink: 0 }}>{formatMeetingTime(instant, tz)}</Text>
      </Group>;
    })}
  </Stack>;
}
