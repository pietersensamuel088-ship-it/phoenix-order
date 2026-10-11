import React, { useState } from 'react';
import { Badge, Button, Group, Paper, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { api, Row } from '../../lib/api';
import { notify } from '../../app/ui';
import { dateShort } from '../../lib/format';
import { PageHeader } from '../../components/common/blocks';
import { ActiveLoaAlert } from './profile';
import { ListState } from '../../components/common/feedback';
import { useList } from '../../hooks/useApi';

// ─────────── My LOA ───────────
export function MyLoaPage() {
  const { data: rows, loading, error, reload } = useList('/member/loa');
  return <>
    <PageHeader title="My LOA History" subtitle="All your past and active leave records." />
    <ListState
      loading={loading}
      error={error}
      empty={!rows.length}
      reload={reload}
      loadingLabel="Loading your LOA records…"
      emptyTitle="No LOA records found"
    >
      <Stack gap="sm">
        {rows.map(r => (
          <Paper key={r.id} p="md" radius="md">
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Text fw={700}>{r.reference}</Text>
              <Badge variant="light" color={r.active ? 'teal' : 'gray'}>{r.active ? 'Active' : 'Ended'}</Badge>
            </Group>
            <Text size="xs" c="dimmed" mt={2}>{dateShort(r.starts_at)} → {dateShort(r.ends_at)}</Text>
            {r.reason && <Text size="sm" mt="xs" className="u-white-space-pre-wrap">{r.reason}</Text>}
          </Paper>
        ))}
      </Stack>
    </ListState>
  </>;
}

// ─────────── Submit LOA ───────────
export function SubmitLoaPage({ me, onSubmitted }: { me: Row; onSubmitted: () => void }) {
  const [reason, setReason] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [busy, setBusy] = useState(false);

  if (me.active_loa) return <>
    <PageHeader title="Request LOA" subtitle="Submit a leave of absence request." />
    <ActiveLoaAlert loa={me.active_loa} title="You already have an active LOA" />
  </>;

  const rangeError = startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()
    ? 'The end date must be after the start date.'
    : undefined;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (rangeError) { notify.error(rangeError); return; }
    setBusy(true);
    try {
      await api('/member/loa', {
        method: 'POST',
        body: JSON.stringify({
          reason,
          starts_at: new Date(startsAt).toISOString(),
          ends_at: new Date(endsAt).toISOString(),
        }),
      });
      notify.success('LOA request submitted! The bot will assign your LOA role shortly.');
      setReason('');
      setStartsAt('');
      setEndsAt('');
      onSubmitted();
    } catch (err) {
      notify.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return <>
    <PageHeader title="Request LOA" subtitle="Submit a leave of absence. The bot will assign your role automatically." />
    <Paper component="form" p="md" radius="md" maw={720} onSubmit={submit}>
      <Stack gap="md">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <TextInput
            label="Start date"
            type="datetime-local"
            required
            value={startsAt}
            onChange={e => setStartsAt(e.currentTarget.value)}
          />
          <TextInput
            label="End date"
            type="datetime-local"
            required
            min={startsAt || undefined}
            value={endsAt}
            onChange={e => setEndsAt(e.currentTarget.value)}
            error={rangeError}
          />
        </SimpleGrid>
        <Textarea
          label="Reason"
          required
          minLength={3}
          autosize
          minRows={3}
          value={reason}
          onChange={e => setReason(e.currentTarget.value)}
          placeholder="Why are you requesting LOA?"
        />
        <Group>
          <Button type="submit" loading={busy} disabled={!!rangeError}>Submit LOA request</Button>
        </Group>
      </Stack>
    </Paper>
  </>;
}
