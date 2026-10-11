import React, { useEffect, useRef, useState } from 'react';
import { Accordion, Alert, Badge, Box, Button, Code, Group, Paper, SimpleGrid, Stack, Text, TextInput, Textarea, Title } from '@mantine/core';
import { api, Row } from '../lib/api';
import { notify } from '../app/ui';
import { date } from '../lib/format';
import { EmptyState, Eyebrow, PageHeader as Header } from '../components/common/blocks';

const emptyForm = { party_name: '', party_password: '', base_location: '', reason: '' };

function Value({ label, children }: { label: string; children: React.ReactNode }) {
  return <Box>
    <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">{label}</Text>
    <Text fw={700} className="u-word-break-break-word">{children}</Text>
  </Box>;
}

/** `canEdit`: PUT /base-info needs admin, so the editor is only offered to admins. */
export function BaseInfoPage({ canEdit = false }: { canEdit?: boolean }) {
  const [data, setData] = useState<Row>();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Row>(emptyForm);
  const followUp = useRef<number | undefined>(undefined);
  const mounted = useRef(true);

  // The poll only refreshes the displayed embed; the edit form is seeded when the editor opens, so polling never clobbers typing.
  const load = () => api('/base-info')
    .then((value: Row) => { if (mounted.current) { setData(value); setError(''); } })
    .catch((e: any) => { if (mounted.current) setError(e.message); });

  useEffect(() => {
    mounted.current = true;
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15000);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
      window.clearTimeout(followUp.current);
    };
  }, []);

  const info = data?.info;
  const events: Row[] = data?.events || [];

  const toggleEditor = () => {
    if (!editing && info) {
      setForm((old: Row) => ({
        ...old,
        party_name: info.party_name || '',
        party_password: info.party_password || '',
        base_location: info.base_location || '',
      }));
    }
    setEditing(!editing);
  };
  const field = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = e.currentTarget.value;
    setForm((old: Row) => ({ ...old, [key]: value }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await api('/base-info', { method: 'PUT', body: JSON.stringify(form) });
      setEditing(false);
      setForm(emptyForm);
      notify.success('Base embed update queued for the bot.');
      load();
      // The bot applies the change a few seconds later; refresh once more to show the result.
      window.clearTimeout(followUp.current);
      followUp.current = window.setTimeout(load, 7000);
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      if (mounted.current) setSaving(false);
    }
  };

  return <>
    <Header title="Base information" subtitle="Current Discord base embed, command history, and delivery diagnostics." />
    <Stack gap="lg">
      {error && <Alert color="red" variant="light">{error}</Alert>}

      {info
        ? <Paper p="lg" radius="md">
            <Stack gap="md">
              <Group justify="space-between">
                <Eyebrow>Current embed</Eyebrow>
                <Badge variant="light" color={info.message_id ? 'teal' : 'gray'}>{info.message_id ? 'Message linked' : 'Not posted'}</Badge>
              </Group>
              <Title order={3}>{info.party_name}</Title>
              <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="md">
                <Value label="Base location">{info.base_location}</Value>
                <Value label="Last updated by">{info.updated_by || 'Phoenix Order Bot'}</Value>
                <Value label="Last update">{info.updated_at ? date(info.updated_at) : 'Unknown'}</Value>
              </SimpleGrid>
              <Group gap="lg">
                <Text size="xs" c="dimmed">Channel ID <Code>{info.channel_id || 'Not recorded'}</Code></Text>
                <Text size="xs" c="dimmed">Message ID <Code>{info.message_id || 'Not recorded'}</Code></Text>
              </Group>
              {canEdit && <Group>
                <Button variant="default" onClick={toggleEditor}>{editing ? 'Close editor' : 'Edit base information'}</Button>
              </Group>}
              {canEdit && editing && <form onSubmit={save}>
                <Stack gap="sm">
                  <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
                    <TextInput label="Party name" required value={form.party_name} onChange={field('party_name')} />
                    <TextInput label="Party password" required description="Posted to the daily password channel when it changes; not shown in the base embed." value={form.party_password} onChange={field('party_password')} />
                    <TextInput label="Base location" required value={form.base_location} onChange={field('base_location')} />
                  </SimpleGrid>
                  <Textarea
                    label="Reason for this change"
                    required
                    minLength={3}
                    autosize
                    minRows={2}
                    value={form.reason}
                    onChange={field('reason')}
                  />
                  <Group>
                    <Button type="submit" loading={saving}>Queue Discord update</Button>
                  </Group>
                </Stack>
              </form>}
            </Stack>
          </Paper>
        : !error && <EmptyState title="Waiting for bot sync">
            Run <Code>/base</Code> or <Code>/updatebase</Code> once after deploying this update.
            The bot will record the current embed and command details here.
          </EmptyState>}

      <Stack gap="sm">
        <Title order={3} tt="uppercase">Command history and diagnostics</Title>
        {events.length
          ? events.map((event: Row) => <Paper key={event.id} p="md" radius="md">
              <Stack gap="sm">
                <Group gap="sm" wrap="wrap">
                  <Text fw={700}>{event.command || 'Base command'}</Text>
                  <Badge variant="light" color={event.operation === 'failed' ? 'red' : 'gray'}>{event.operation || 'recorded'}</Badge>
                  <Text size="xs" c="dimmed" ml="auto" component="time">{date(event.at)}</Text>
                </Group>
                <Text size="sm">
                  Used by <b>{event.actor?.display_name || event.actor?.username || 'Discord member'}</b> · ID <Code>{event.actor_id || 'unknown'}</Code>
                </Text>
                <Accordion variant="separated" multiple chevronPosition="left">
                  {event.old && <Accordion.Item value="old">
                    <Accordion.Control>Previous values</Accordion.Control>
                    <Accordion.Panel><Code block>{JSON.stringify(event.old, null, 2)}</Code></Accordion.Panel>
                  </Accordion.Item>}
                  <Accordion.Item value="details">
                    <Accordion.Control>Embed and delivery details</Accordion.Control>
                    <Accordion.Panel>
                      <Code block>{JSON.stringify({ info: event.new, diagnostics: event.diagnostics }, null, 2)}</Code>
                    </Accordion.Panel>
                  </Accordion.Item>
                </Accordion>
                {event.diagnostics?.error && <Alert color="red" variant="light">{event.diagnostics.error}</Alert>}
              </Stack>
            </Paper>)
          : <Text c="dimmed">No base command history recorded yet.</Text>}
      </Stack>
    </Stack>
  </>;
}
