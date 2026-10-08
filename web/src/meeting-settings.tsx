import React, { useEffect, useMemo, useState } from 'react';
import { ActionIcon, Badge, Button, Divider, Group, NumberInput, Paper, Radio, Stack, Table, Text, TextInput } from '@mantine/core';
import { LuTrash2 } from 'react-icons/lu';
import { api, Row } from './api';
import { MultiSelect, Select } from './select';
import { confirmAction, notify } from './ui';
import { Eyebrow } from './components';
import { mentionOptions, mentionsFrom } from './discord';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((label, i) => ({ value: String(i), label }));
const AUDIENCES = [{ value: 'everyone', label: 'Everyone' }, { value: 'officers', label: 'Officers' }];

// Settings card: weekly meeting time, one-off custom meetings, and a test reminder DM.
export function MeetingCard() {
  const [cfg, setCfg] = useState<Row>();
  const [weekday, setWeekday] = useState('4'), [time, setTime] = useState('23:00'), [minutes, setMinutes] = useState<number | string>(60);
  const [custom, setCustom] = useState<Row[]>([]);
  const [title, setTitle] = useState(''), [when, setWhen] = useState(''), [audience, setAudience] = useState('everyone');
  const [mode, setMode] = useState('me'), [picked, setPicked] = useState<string[]>([]);
  const [roles, setRoles] = useState<Row[]>([]), [members, setMembers] = useState<Row[]>([]);
  const [busy, setBusy] = useState(''), [testResult, setTestResult] = useState<string>();
  const fail = (e: any) => notify.error(e.message);

  const loadCustom = () => api('/meeting/custom').then(setCustom).catch(fail);
  useEffect(() => {
    api('/meeting/settings').then((v: Row) => { setCfg(v); setWeekday(String(v.weekday)); setTime(v.time); setMinutes(v.reminder_minutes); }).catch(fail);
    loadCustom();
    api('/discord-roles').then(setRoles).catch(() => {});
    api('/members').then(setMembers).catch(() => {});
  }, []);
  const options = useMemo(() => mentionOptions(roles, members).filter(o => o.value !== 'everyone' && o.value !== 'here'), [roles, members]);

  const mins = Number(minutes);
  const minsOk = Number.isInteger(mins) && mins >= 5 && mins <= 1440;
  const dirty = cfg && (Number(weekday) !== cfg.weekday || time !== cfg.time || mins !== cfg.reminder_minutes);
  const saveWeekly = async () => {
    setBusy('weekly');
    try {
      const v = await api('/meeting/settings', { method: 'PUT', body: JSON.stringify({ weekday: Number(weekday), time, reminder_minutes: mins, timezone: cfg?.timezone }) });
      setCfg({ ...cfg, ...v, weekday: Number(weekday), time, reminder_minutes: mins });
      notify.success('Weekly meeting saved.');
    } catch (e: any) { fail(e); } finally { setBusy(''); }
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

  return <Paper p="lg" radius="md">
    <Stack gap="md">
      <Eyebrow>Meetings</Eyebrow>
      <Text size="sm" c="dimmed">Weekly meeting time{cfg?.timezone ? ` (${cfg.timezone})` : ''}, one-off custom meetings, and a test reminder DM.</Text>
      <Group gap="xs" align="flex-end">
        <Select label="Weekday" value={weekday} onChange={setWeekday} options={DAYS} w={160} />
        <TextInput label="Time" type="time" value={time} onChange={e => setTime(e.currentTarget.value)} w={120} />
        <NumberInput label="Remind (minutes before)" min={5} max={1440} allowDecimal={false} w={190} value={minutes} onChange={setMinutes} />
        <Button color="ember" loading={busy === 'weekly'} disabled={!dirty || !time || !minsOk} onClick={saveWeekly}>Save</Button>
      </Group>

      <Divider />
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
  </Paper>;
}
