import React, { Fragment, useEffect, useRef, useState } from 'react';
import { Badge, Box, Button, Group, Loader, Modal, Paper, Stack, Table, Text, TextInput } from '@mantine/core';
import { api, Row } from '../lib/api';
import { notify } from '../app/ui';
import { Select } from '../components/common/select';
import { EmptyState, PageHeader as Header, Person } from '../components/common/blocks';
import { ATTENDANCE_LABEL, Answer, STATUS_COLOR, meetingLabel } from './meeting-forms';

const opts = (o: Record<string, string>) => [{ value: '', label: 'All' }, ...Object.entries(o).map(([value, label]) => ({ value, label }))];
const TYPES = opts({ weekly: 'Weekly', custom: 'Custom' });
const STATUSES = opts({ past: 'Past', upcoming: 'Upcoming', skipped: 'Skipped' });
const ATTENDANCES = opts(ATTENDANCE_LABEL);
const FORM_STATUSES = opts({ pending: 'Pending', approved: 'Approved', rejected: 'Declined' });
const EMPTY = { date_from: '', date_to: '', type: '', status: '', attendance: '', member_id: '', form_status: '' };

const when = (m: Row) => m.type === 'weekly'
  ? meetingLabel(String(m.date).slice(0, 10))
  : new Date(m.date).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function Detail({ id, close }: { id?: string; close: () => void }) {
  const [data, setData] = useState<Row>();
  const [open, setOpen] = useState<number>();
  useEffect(() => {
    setData(undefined); setOpen(undefined);
    if (!id) return;
    let live = true;
    api(`/meeting/history/${id}`).then(v => live && setData(v)).catch((e: any) => { if (live) { notify.error(e.message); close(); } });
    return () => { live = false; };
  }, [id]);
  const m = data?.meeting;
  return <Modal opened={!!id} onClose={close} size="xl" title={m ? `${m.title || 'Weekly meeting'} · ${when(m)}` : 'Meeting'}>
    {!data ? <Loader size="sm" /> : <Stack gap="md">
      <Group gap="xs">
        <Badge variant="light" color={m.type === 'weekly' ? 'gray' : 'ember'}>{m.type}</Badge>
        <Badge variant="light" color={m.status === 'past' || m.status === 'skipped' ? 'gray' : 'teal'}>{m.status}</Badge>
        {m.audience && <Badge variant="light">{m.audience}</Badge>}
      </Group>
      <Paper p="md" radius="md">
        <Text fw={700} mb="xs">Notes & Announcements</Text>
        {data.announcements.length
          ? <Stack gap="sm">{data.announcements.map((a: Row) => <Answer key={a.id} label={`${a.title} · ${new Date(a.published_at).toLocaleString()}`}>{a.body}</Answer>)}</Stack>
          : <Text size="sm" c="dimmed">None posted within 24h of the meeting.</Text>}
      </Paper>
      <Text fw={700}>Forms ({data.forms.length})</Text>
      {data.forms.length ? <Table highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>Member</Table.Th><Table.Th>Attendance</Table.Th><Table.Th>Status</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{data.forms.map((f: Row) => <Fragment key={f.id}>
          <Table.Tr style={{ cursor: 'pointer' }} onClick={() => setOpen(open === f.id ? undefined : f.id)}>
            <Table.Td><Person avatar={f.member?.avatar_url} name={f.member?.display_name || f.member_id} sub={`@${f.member?.username || 'unknown'}`} /></Table.Td>
            <Table.Td><Badge variant="light" color={f.attendance === 'no' ? 'red' : 'gray'}>{ATTENDANCE_LABEL[f.attendance]}</Badge></Table.Td>
            <Table.Td><Badge variant="light" color={STATUS_COLOR[f.status] || 'gray'}>{f.status}</Badge></Table.Td>
          </Table.Tr>
          {open === f.id && <Table.Tr><Table.Td colSpan={3}><Stack gap="sm">
            {f.absence_reason && <Answer label={f.attendance === 'no' ? 'Reason' : 'Note'}>{f.absence_reason}</Answer>}
            {f.topics && <Answer label="To bring up">{f.topics}</Answer>}
            {f.suggestions && <Answer label="Suggestions">{f.suggestions}</Answer>}
            {f.concerns && <Answer label="Concerns">{f.concerns}</Answer>}
            {f.shoutouts && <Answer label="Shout-outs">{f.shoutouts}</Answer>}
            {f.staff_note && <Answer label="Staff note">{f.staff_note}</Answer>}
            {!(f.absence_reason || f.topics || f.suggestions || f.concerns || f.shoutouts) && <Answer label="Answers" dimmed>Attendance only.</Answer>}
          </Stack></Table.Td></Table.Tr>}
        </Fragment>)}</Table.Tbody>
      </Table> : <Text size="sm" c="dimmed">No forms for this meeting.</Text>}
    </Stack>}
  </Modal>;
}

export function MeetingsHistoryPage() {
  const [f, setF] = useState(EMPTY);
  const [rows, setRows] = useState<Row[]>();
  const [members, setMembers] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<string>();
  // Only the latest request may update the page: quick filter changes can resolve out of order.
  const latest = useRef(0);

  useEffect(() => {
    api('/members').then(v => setMembers(Array.isArray(v) ? v : [])).catch(() => {});
  }, []);
  useEffect(() => {
    const request = ++latest.current;
    setLoading(true);
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`/meeting/history${qs ? `?${qs}` : ''}`)
      .then(v => { if (request === latest.current) setRows(v); })
      .catch((e: any) => { if (request === latest.current) notify.error(e.message); })
      .finally(() => { if (request === latest.current) setLoading(false); });
    return () => { latest.current++; };
  }, [f]);

  const set = (k: keyof typeof EMPTY) => (v: string) => setF(old => ({ ...old, [k]: v }));
  const date = (k: 'date_from' | 'date_to', label: string) =>
    <TextInput type="date" label={label} value={f[k]} onChange={e => set(k)(e.currentTarget.value)} />;

  return <>
    <Header title="Meeting History" subtitle="Every weekly and custom meeting, with attendance and forms." />
    <Group gap="sm" mb="lg" align="flex-end" wrap="wrap">
      {date('date_from', 'From')}
      {date('date_to', 'To')}
      <Select w={140} label="Type" value={f.type} onChange={set('type')} options={TYPES} />
      <Select w={140} label="Status" value={f.status} onChange={set('status')} options={STATUSES} />
      <Select w={160} label="Attendance" value={f.attendance} onChange={set('attendance')} options={ATTENDANCES} />
      <Select w={160} label="Form status" value={f.form_status} onChange={set('form_status')} options={FORM_STATUSES} />
      <Select w={220} label="Person" value={f.member_id} onChange={set('member_id')}
        options={[{ value: '', label: 'Anyone' }, ...members.map(m => ({ value: String(m.discord_id), label: m.display_name || m.username || String(m.discord_id), hint: m.username ? `@${m.username}` : '' }))]} />
      <Button variant="default" onClick={() => setF(EMPTY)}>Reset</Button>
      {loading && <Loader size="sm" mb={8} aria-label="Loading meetings" />}
    </Group>
    {!rows ? <Loader size="sm" /> : rows.length
      ? <Box style={{ overflowX: 'auto' }}><Table highlightOnHover>
          <Table.Thead><Table.Tr>
            <Table.Th>Date</Table.Th><Table.Th>Type</Table.Th><Table.Th>Status</Table.Th>
            <Table.Th>Attending</Table.Th><Table.Th>Maybe</Table.Th><Table.Th>No</Table.Th><Table.Th />
          </Table.Tr></Table.Thead>
          <Table.Tbody>{rows.map(m => <Table.Tr key={m.id}>
            <Table.Td>{when(m)}{m.title && <Text size="xs" c="dimmed">{m.title}</Text>}</Table.Td>
            <Table.Td><Badge variant="light" color={m.type === 'weekly' ? 'gray' : 'ember'}>{m.type}</Badge></Table.Td>
            <Table.Td><Badge variant="light" color={m.status === 'past' || m.status === 'skipped' ? 'gray' : 'teal'}>{m.status}</Badge></Table.Td>
            <Table.Td>{m.attendance_count}/{m.total_count}</Table.Td>
            <Table.Td>{m.maybe_count}</Table.Td>
            <Table.Td>{m.no_count}</Table.Td>
            <Table.Td><Button size="xs" variant="light" onClick={() => setView(m.id)}>View details</Button></Table.Td>
          </Table.Tr>)}</Table.Tbody>
        </Table></Box>
      : <EmptyState title="No meetings match">Change or reset the filters.</EmptyState>}
    <Detail id={view} close={() => setView(undefined)} />
  </>;
}
