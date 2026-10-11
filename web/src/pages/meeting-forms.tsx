import React, { useEffect, useRef, useState } from 'react';
import { Badge, Box, Button, Group, Loader, LoadingOverlay, Paper, Stack, Text, TextInput } from '@mantine/core';
import { api, Row } from '../lib/api';
import { notify } from '../app/ui';
import { MultiSelect, Select } from '../components/common/select';
import { date } from '../lib/format';
import { EmptyState, PageHeader as Header, Person, StatGrid } from '../components/common/blocks';

export const ATTENDANCE_LABEL: Record<string, string> = { yes: 'Attending', maybe: 'Maybe', no: 'Not attending' };

export const STATUS_COLOR: Record<string, string> = { pending: 'yellow', approved: 'teal', rejected: 'red' };
const FILTER_OPTIONS = [
  { value: 'pending', label: 'Pending review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Declined' },
  { value: 'yes', label: 'Attending' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'no', label: 'Not attending' },
];

export const meetingLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

export function Answer({ label, children, dimmed }: { label: string; children: React.ReactNode; dimmed?: boolean }) {
  return <Box>
    <Text size="xs" c="dimmed" tt="uppercase" fw={700} className="u-letter-spacing-1px">{label}</Text>
    <Text size="sm" c={dimmed ? 'dimmed' : undefined} className="u-white-space-pre-wrap">{children}</Text>
  </Box>;
}

export function MeetingFormsPage() {
  const [data, setData] = useState<Row>();
  const [day, setDay] = useState('');
  const [filter, setFilter] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<{ id: number; status: string }>();
  const [loading, setLoading] = useState(false);
  // Only the latest request may update the page: switching dates quickly can resolve out of order.
  const latest = useRef(0);

  const load = async (d = day) => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const value: Row = await api(`/meeting-forms${d ? `?meeting_date=${d}` : ''}`);
      if (request !== latest.current) return;
      setData(value);
      if (!d) setDay(value.meeting_date);
    } catch (e: any) {
      if (request === latest.current) notify.error(e.message);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  };
  useEffect(() => {
    load();
    return () => { latest.current++; };
  }, []);

  if (!data) return <Group gap="sm"><Loader size="sm" /><Text c="dimmed">Loading meeting forms…</Text></Group>;

  const forms: Row[] = data.forms;
  const start = new Date(data.schedule.next_meeting);
  const isNext = data.meeting_date === data.schedule.meeting_date;
  const count = (f: (r: Row) => boolean) => forms.filter(f).length;
  const shown = forms.filter(r => !filter.length || filter.includes(r.status) || filter.includes(r.attendance));

  const review = async (row: Row, status: string) => {
    if (busy) return;
    setBusy({ id: row.id, status });
    try {
      await api(`/meeting-forms/${row.id}`, { method: 'PATCH', body: JSON.stringify({ status, staff_note: notes[row.id] ?? row.staff_note ?? '' }) });
      notify.success(status === 'pending' ? 'Moved back to pending.' : `Form ${status}.`);
      await load();
    } catch (e: any) {
      notify.error(e.message);
    } finally {
      setBusy(undefined);
    }
  };

  return <>
    <Header
      title="Weekly meeting forms"
      subtitle={`Members fill these in before the meeting every ${data.schedule.label}. Approve the points you want on the agenda.`}
    />
    <Group gap="sm" mb="lg" align="flex-end" wrap="wrap">
      <Select
        w={300}
        label="Meeting"
        value={day}
        disabled={loading && !day}
        onChange={d => { setDay(d); load(d); }}
        options={data.dates.map((d: string) => ({ value: d, label: meetingLabel(d), hint: d === data.schedule.meeting_date ? 'next' : '' }))}
      />
      <Stack gap={4}>
        <Text size="sm" fw={500} aria-hidden>Show</Text>
        <MultiSelect w={320} label="Show" placeholder="All forms" value={filter} onChange={setFilter} options={FILTER_OPTIONS} />
      </Stack>
      {loading && <Loader size="sm" mb={8} aria-label="Loading forms" />}
    </Group>

    <StatGrid stats={[
      { label: 'Forms', value: forms.length },
      { label: 'Attending', value: count(r => r.attendance === 'yes') },
      { label: 'Maybe', value: count(r => r.attendance === 'maybe') },
      { label: 'Not attending', value: count(r => r.attendance === 'no') },
      { label: 'Pending review', value: count(r => r.status === 'pending') },
    ]} />

    {isNext && <Text size="sm" c="dimmed" mb="md">
      Next meeting: {start.toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} (your time).
      {data.schedule.dm_reminders === false
        ? ' DM reminders are off.'
        : ` The bot DMs a reminder to ${data.reminder_recipients} members ${data.schedule.reminder_minutes} minutes before.`}
    </Text>}

    <Box pos="relative">
      <LoadingOverlay visible={loading} zIndex={5} overlayProps={{ blur: 1, backgroundOpacity: 0.3 }} />
      {shown.length
        ? <Stack gap="md">
            {shown.map(row => {
              const hasAnswers = row.topics || row.suggestions || row.concerns || row.shoutouts || row.absence_reason;
              const rowBusy = busy?.id === row.id;
              const otherBusy = Boolean(busy) && !rowBusy;
              const action = (status: string) => ({
                loading: rowBusy && busy?.status === status,
                disabled: otherBusy || (rowBusy && busy?.status !== status),
                onClick: () => review(row, status),
              });
              return <Paper
                key={row.id}
                p="md"
                radius="md"
                style={{ borderLeft: `3px solid var(--mantine-color-${STATUS_COLOR[row.status] || 'gray'}-6)` }}
              >
                <Stack gap="md">
                  <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
                    <Person
                      avatar={row.member?.avatar_url}
                      name={row.member?.display_name || row.member_id}
                      sub={`@${row.member?.username || 'unknown'}${row.member?.steam_id64 ? ` · Steam ${row.member.steam_id64}` : ''} · sent ${date(row.updated_at)}`}
                    />
                    <Group gap="xs">
                      <Badge variant="light" color={row.attendance === 'no' ? 'red' : 'gray'}>{ATTENDANCE_LABEL[row.attendance]}</Badge>
                      <Badge variant="light" color={STATUS_COLOR[row.status] || 'gray'}>{row.status}</Badge>
                    </Group>
                  </Group>
                  <Stack gap="sm">
                    {row.absence_reason && <Answer label={row.attendance === 'no' ? 'Reason' : 'Note'}>{row.absence_reason}</Answer>}
                    {row.topics && <Answer label="To bring up">{row.topics}</Answer>}
                    {row.suggestions && <Answer label="Suggestions">{row.suggestions}</Answer>}
                    {row.concerns && <Answer label="Concerns">{row.concerns}</Answer>}
                    {row.shoutouts && <Answer label="Shout-outs">{row.shoutouts}</Answer>}
                    {!hasAnswers && <Answer label="Answers" dimmed>Attendance only, nothing else to discuss.</Answer>}
                  </Stack>
                  <Group gap="xs" align="flex-end" wrap="wrap">
                    <TextInput
                      flex={1}
                      miw={220}
                      label="Staff note"
                      value={notes[row.id] ?? row.staff_note ?? ''}
                      onChange={e => { const value = e.currentTarget.value; setNotes(old => ({ ...old, [row.id]: value })); }}
                      placeholder="Note to the member (optional)"
                    />
                    {row.status !== 'approved' && <Button {...action('approved')}>Approve</Button>}
                    {row.status !== 'rejected' && <Button color="red" {...action('rejected')}>Decline</Button>}
                    {row.status !== 'pending' && <Button variant="default" {...action('pending')}>Reset</Button>}
                  </Group>
                </Stack>
              </Paper>;
            })}
          </Stack>
        : <EmptyState title={forms.length ? 'No forms match the filter' : 'No forms for this meeting yet'}>
            {forms.length ? 'Clear the filter to see every form.' : 'Members fill them in from their Member Panel → Weekly Meeting.'}
          </EmptyState>}
    </Box>
  </>;
}
