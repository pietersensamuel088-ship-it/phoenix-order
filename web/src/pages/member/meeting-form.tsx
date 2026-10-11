import React, { useEffect, useState } from 'react';
import {
  Badge, Button, Group, Paper, Radio, SimpleGrid, Stack, Table, Text, Textarea, Title,
} from '@mantine/core';
import { api, Row } from '../../lib/api';
import { notify } from '../../app/ui';
import { EmptyState, PageHeader } from '../../components/common/blocks';
import { LoadError, Loading } from '../../components/common/feedback';
import { meetingStatusColor } from './shared';
import { useApi } from '../../hooks/useApi';

const ATTENDANCE = [
  { value: 'yes', label: "Yes, I'll be there" },
  { value: 'maybe', label: 'Maybe' },
  { value: 'no', label: "No, I can't make it" },
];
const attendanceLabel = (value: string) => ATTENDANCE.find(a => a.value === value)?.label || value;
const formStatusLabel: Record<string, string> = {
  pending: 'Waiting for staff review',
  approved: 'Approved by staff',
  rejected: 'Declined by staff',
};

const EMPTY = { attendance: 'yes', absence_reason: '', topics: '', suggestions: '', concerns: '', shoutouts: '' };
type FormState = typeof EMPTY;

function countdown(to: string) {
  const ms = new Date(to).getTime() - Date.now();
  if (ms <= 0) return 'now';
  const h = Math.floor(ms / 3600000), d = Math.floor(h / 24);
  if (d) return `in ${d}d ${h % 24}h`;
  if (h) return `in ${h}h ${Math.floor(ms / 60000) % 60}m`;
  return `in ${Math.floor(ms / 60000)}m`;
}

/** Re-renders every `ms` so relative times stay fresh; the timer is cleared on unmount. */
function useTick(ms: number) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick(t => t + 1), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
}

const fromSubmitted = (submitted?: Row | null): FormState => submitted
  ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map(k => [k, submitted[k] ?? EMPTY[k as keyof FormState]])) }
  : EMPTY;

function Answer({ label, children }: { label: string; children: React.ReactNode }) {
  return <>
    <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">{label}</Text>
    <Text size="sm" className="u-white-space-pre-wrap">{children}</Text>
  </>;
}

export function MeetingFormPage() {
  const { data, loading, error, reload } = useApi<Row | undefined>('/member/meeting-form', undefined);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  useTick(30000);

  // Reset the form whenever fresh data arrives.
  useEffect(() => {
    if (!data) return;
    setForm(fromSubmitted(data.form));
    setEditing(!data.form);
  }, [data]);

  if (!data) {
    if (error) return <LoadError error={error} retry={reload} title="Could not load the meeting form" />;
    return <Loading label="Loading the meeting form…" />;
  }

  const { schedule, form: submitted, history } = data;
  const start = new Date(schedule.next_meeting);
  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.currentTarget.value;
    setForm(old => ({ ...old, [key]: value }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    // "yes" has no absence reason: don't send a stale one left over from "no"/"maybe".
    const payload = { ...form, absence_reason: form.attendance === 'yes' ? '' : form.absence_reason };
    try {
      await api('/member/meeting-form', { method: 'PUT', body: JSON.stringify(payload) });
      notify.success(submitted ? 'Meeting form updated.' : 'Meeting form sent to staff.');
      await reload({ quiet: true });
    } catch (err) {
      notify.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const canEdit = schedule.forms_open && (!submitted || submitted.status === 'pending');

  return <>
    <PageHeader
      title="Weekly Meeting"
      subtitle={`Every ${schedule.label}. Fill this in before the meeting so staff can plan the agenda.`}
    />

    {error && <LoadError error={error} retry={reload} title="Could not refresh the meeting form" />}

    <Paper p="md" radius="md" mb="md">
      <Group justify="space-between" wrap="wrap" gap="sm">
        <Stack gap={2}>
          <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">Next meeting</Text>
          <Title order={3}>
            {start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
            {' · '}
            {start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
          </Title>
          <Text size="xs" c="dimmed">your local time · {countdown(schedule.next_meeting)}</Text>
        </Stack>
        {submitted && (
          <Badge size="lg" variant="light" color={meetingStatusColor[submitted.status] || 'gray'}>
            {formStatusLabel[submitted.status] || submitted.status}
          </Badge>
        )}
      </Group>
    </Paper>

    {submitted && !editing && (
      <Paper p="md" radius="md" mb="md">
        <SimpleGrid cols={1} spacing={4}>
          <Answer label="Attending">{attendanceLabel(submitted.attendance)}</Answer>
          {submitted.absence_reason && <Answer label="Reason">{submitted.absence_reason}</Answer>}
          {submitted.topics && <Answer label="To bring up">{submitted.topics}</Answer>}
          {submitted.suggestions && <Answer label="Suggestions">{submitted.suggestions}</Answer>}
          {submitted.concerns && <Answer label="Concerns">{submitted.concerns}</Answer>}
          {submitted.shoutouts && <Answer label="Shout-outs">{submitted.shoutouts}</Answer>}
          {submitted.staff_note && <Answer label="Staff note">{submitted.staff_note}</Answer>}
        </SimpleGrid>
        {schedule.forms_open && submitted.status === 'pending' && (
          <Group mt="md">
            <Button variant="default" onClick={() => setEditing(true)}>Edit my answers</Button>
          </Group>
        )}
        {submitted.status !== 'pending' && (
          <Text size="sm" c="dimmed" mt="md">
            Staff have {submitted.status === 'rejected' ? 'declined' : submitted.status} this form, so it can no longer
            be changed. Ask staff if something needs updating.
          </Text>
        )}
      </Paper>
    )}

    {editing && canEdit && (
      <Paper component="form" p="md" radius="md" mb="md" onSubmit={submit}>
        <Stack gap="md">
          <Radio.Group
            label="Will you attend?"
            required
            value={form.attendance}
            onChange={value => setForm(old => ({ ...old, attendance: value }))}
          >
            <Group mt="xs" gap="lg">
              {ATTENDANCE.map(a => <Radio key={a.value} value={a.value} label={a.label} />)}
            </Group>
          </Radio.Group>

          {form.attendance === 'no' && (
            <Textarea
              label="Why can't you make it?"
              required
              maxLength={1000}
              autosize
              minRows={2}
              value={form.absence_reason}
              onChange={set('absence_reason')}
              placeholder="Work, travel, school…"
            />
          )}
          {form.attendance === 'maybe' && (
            <Textarea
              label="Anything staff should know?"
              maxLength={1000}
              autosize
              minRows={2}
              value={form.absence_reason}
              onChange={set('absence_reason')}
              placeholder="Optional: e.g. I might join late"
            />
          )}
          <Textarea
            label="Anything you want to bring up?"
            maxLength={3000}
            autosize
            minRows={3}
            value={form.topics}
            onChange={set('topics')}
            placeholder="Topics for the agenda, questions for leadership…"
          />
          <Textarea
            label="Suggestions"
            maxLength={3000}
            autosize
            minRows={3}
            value={form.suggestions}
            onChange={set('suggestions')}
            placeholder="Ideas for events, raids, base, rules or the Discord"
          />
          <Textarea
            label="Concerns or problems"
            description="Only staff can see this."
            maxLength={3000}
            autosize
            minRows={3}
            value={form.concerns}
            onChange={set('concerns')}
            placeholder="Issues with members, rules or decisions"
          />
          <Textarea
            label="Shout-outs"
            maxLength={1500}
            autosize
            minRows={2}
            value={form.shoutouts}
            onChange={set('shoutouts')}
            placeholder="Who did great this week and deserves recognition?"
          />
          <Group>
            <Button type="submit" loading={busy}>{submitted ? 'Save changes' : 'Send to staff'}</Button>
            {submitted && (
              <Button
                variant="default"
                disabled={busy}
                onClick={() => { setForm(fromSubmitted(submitted)); setEditing(false); }}
              >
                Cancel
              </Button>
            )}
          </Group>
        </Stack>
      </Paper>
    )}

    {!schedule.forms_open && !submitted && (
      <EmptyState title="The meeting has started">
        Forms for this meeting are closed. The form for next week opens when this meeting ends.
      </EmptyState>
    )}

    {history?.length > 0 && (
      <Paper p="md" radius="md" mt="md">
        <Title order={4} mb="sm">Your previous forms</Title>
        <Table.ScrollContainer minWidth={420}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Meeting</Table.Th>
                <Table.Th>Attendance</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {history.map((h: Row) => (
                <Table.Tr key={h.id}>
                  <Table.Td fw={600}>
                    {new Date(`${h.meeting_date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </Table.Td>
                  <Table.Td>{attendanceLabel(h.attendance)}</Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={meetingStatusColor[h.status] || 'gray'}>{h.status}</Badge>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>
    )}
  </>;
}
