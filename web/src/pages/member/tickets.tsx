import React, { useEffect, useState } from 'react';
import {
  Alert, Badge, Box, Button, Checkbox, Group, Paper, Radio, SegmentedControl, SimpleGrid, Stack, Text, TextInput,
  Textarea, Title,
} from '@mantine/core';
import { LuPlus, LuSend } from 'react-icons/lu';
import { api, Row } from '../../lib/api';
import { notify } from '../../app/ui';
import { Select } from '../../components/common/select';
import { date, pretty } from '../../lib/format';
import { EmptyState, PageHeader } from '../../components/common/blocks';
import { LoadError, Loading } from '../../components/common/feedback';
import { asList, useApi, useList } from '../../hooks/useApi';

const FORM_CATEGORIES = [
  { id: 'report_player', label: 'Report a Player', icon: '🚨', hint: 'Report toxic behavior, cheating, or rule breaking.' },
  { id: 'report_officer', label: 'Report an Officer', icon: '🛡️', hint: 'Confidential misconduct report directly to High Command.' },
  { id: 'anonymous', label: 'Anonymous Feedback', icon: '🕵️', hint: 'Submit feedback without your Discord name attached.' },
  { id: 'general_ticket', label: 'General Support', icon: '💬', hint: 'Questions about ranks, Discord roles, or clan permissions.' },
  { id: 'suggestion', label: 'Clan Suggestion', icon: '💡', hint: 'Ideas for events, bot features, or operations.' },
  { id: 'custom_request', label: 'Custom Request', icon: '📋', hint: 'Requests for gang supplies, events, or base operations.' },
];

const ticketStatusColor: Record<string, string> = { open: 'blue', in_progress: 'yellow', resolved: 'teal', closed: 'gray' };
const POLL_MS = 6000;

// ─────────── New ticket form ───────────
function NewTicketForm({ onCreated }: { onCreated: () => void }) {
  const [category, setCategory] = useState('report_player');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetName, setTargetName] = useState('');
  const [targetId, setTargetId] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  // The roster only powers the member picker; if it fails, typing a name still works.
  const { data: roster } = useList('/member/roster');

  const rosterOptions = roster.map(m => ({
    value: m.discord_id,
    label: m.display_name,
    hint: `@${m.username}${m.rank ? ` · ${m.rank.name}` : ''}`,
  }));
  const pickedMember = roster.find(m => m.discord_id === targetId && m.display_name === targetName);

  // A roster pick fills the name and Discord ID; anything typed that matches no member is kept as plain text.
  const pickTarget = (value: string) => {
    const m = roster.find(x => x.discord_id === value);
    if (m) {
      setTargetName(m.display_name);
      setTargetId(m.discord_id);
    } else {
      setTargetName(value);
      if (pickedMember) setTargetId('');
    }
  };

  const changeCategory = (value: string) => {
    setCategory(value);
    if (value === 'anonymous') setIsAnonymous(true);
  };

  const isReport = category === 'report_player' || category === 'report_officer';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (isReport && !targetName.trim()) {
      notify.error('Pick or type the name of the member you are reporting.');
      return;
    }
    setBusy(true);
    try {
      await api('/member/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title,
          description,
          // Only reports carry a target; don't leak a name typed before switching category.
          target_name: (isReport && targetName) || null,
          target_id: (isReport && targetId) || null,
          is_anonymous: isAnonymous || category === 'anonymous',
        }),
      });
      notify.success('Form / Ticket submitted successfully! Staff will review it.');
      setTitle('');
      setDescription('');
      setTargetName('');
      setTargetId('');
      setIsAnonymous(false);
      onCreated();
    } catch (err) {
      notify.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper component="form" p="md" radius="md" onSubmit={submit}>
      <Stack gap="md">
        <Radio.Group label="Form category" required value={category} onChange={changeCategory}>
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm" mt="xs">
            {FORM_CATEGORIES.map(c => (
              <Radio.Card key={c.id} value={c.id} p="sm" radius="md">
                <Group wrap="nowrap" align="flex-start" gap="sm">
                  <Radio.Indicator mt={2} />
                  <Text fz={20} lh={1} aria-hidden>{c.icon}</Text>
                  <Box miw={0}>
                    <Text fw={700} size="sm">{c.label}</Text>
                    <Text size="xs" c="dimmed">{c.hint}</Text>
                  </Box>
                </Group>
              </Radio.Card>
            ))}
          </SimpleGrid>
        </Radio.Group>

        <TextInput
          label="Subject / Title"
          required
          minLength={3}
          placeholder="Brief summary of the inquiry or report"
          value={title}
          onChange={e => setTitle(e.currentTarget.value)}
        />

        {isReport && (
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            <Select
              label="Reported Member / Officer Name"
              required
              allowCustom
              value={pickedMember ? pickedMember.discord_id : targetName}
              onChange={pickTarget}
              placeholder="Search the roster or type a name"
              options={rosterOptions}
            />
            <TextInput
              label="SteamID64 / Discord ID (if known)"
              placeholder={pickedMember ? 'Filled from the roster' : '17-digit Steam ID or Discord ID'}
              value={targetId}
              onChange={e => setTargetId(e.currentTarget.value)}
            />
          </SimpleGrid>
        )}

        <Textarea
          label="Detailed Description & Evidence"
          required
          minLength={5}
          autosize
          minRows={4}
          placeholder="Provide complete details, timeline, context, and any image/clip links…"
          value={description}
          onChange={e => setDescription(e.currentTarget.value)}
        />

        <Checkbox
          label="Submit confidentially / anonymously"
          description="Hides your identity from non-command staff."
          checked={isAnonymous || category === 'anonymous'}
          disabled={category === 'anonymous'}
          onChange={e => setIsAnonymous(e.currentTarget.checked)}
        />

        <Group>
          <Button type="submit" loading={busy} leftSection={<LuSend />}>Submit Form / Ticket</Button>
        </Group>
      </Stack>
    </Paper>
  );
}

// ─────────── Ticket card ───────────
function TicketCard({ ticket: t, onMessages }: { ticket: Row; onMessages: (messages: Row[]) => void }) {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const cat = FORM_CATEGORIES.find(c => c.id === t.category) || { label: pretty(t.category), icon: '✉' };
  const messages: Row[] = t.messages || [];

  const send = async () => {
    const text = reply.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const res = await api(`/member/tickets/${t.id}/reply`, { method: 'POST', body: JSON.stringify({ text }) });
      setReply('');
      onMessages(res.messages);
      notify.success('Reply sent to staff.');
    } catch (err) {
      notify.error((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Paper p="md" radius="md" component="article">
      <Stack gap="sm">
        <Box>
          <Group gap="xs" wrap="wrap">
            <Badge variant="outline" color="gray">{cat.icon} {cat.label}</Badge>
            <Badge variant="light" color={ticketStatusColor[t.status] || 'gray'}>{pretty(t.status)}</Badge>
          </Group>
          <Title order={4} mt={6}>#{t.id} · {t.title}</Title>
          <Text size="xs" c="dimmed">
            Submitted {date(t.created_at)}{t.is_anonymous ? ' · (Anonymous Submission)' : ''}
          </Text>
        </Box>

        {(t.target_name || t.target_id) && (
          <Text size="sm">
            <Text span c="dimmed" size="xs">Reported subject: </Text>
            <b>{t.target_name || '—'}</b> {t.target_id ? `(${t.target_id})` : ''}
          </Text>
        )}

        <Text size="sm" className="u-white-space-pre-wrap">{t.description}</Text>

        {t.staff_notes && (
          <Alert variant="light" color="teal" title="Staff resolution note">
            <Text size="sm" className="u-white-space-pre-wrap">{t.staff_notes}</Text>
          </Alert>
        )}

        {messages.length > 0 && (
          <Stack gap="xs">
            <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">
              Conversation & staff replies ({messages.length})
            </Text>
            {messages.map((m, idx) => (
              <Paper
                key={idx}
                p="sm"
                radius="md"
                withBorder={false}
                bg={m.is_staff ? 'var(--mantine-color-ember-light)' : 'var(--mantine-color-dark-6)'}
                ml={m.is_staff ? 0 : 'xl'}
                mr={m.is_staff ? 'xl' : 0}
              >
                <Group justify="space-between" gap="xs" wrap="wrap">
                  <Text size="sm" fw={700}>
                    {m.sender_name}
                    {m.is_staff && <Badge size="xs" ml={6} variant="light">Staff</Badge>}
                  </Text>
                  <Text size="xs" c="dimmed" component="time">{date(m.at)}</Text>
                </Group>
                <Text size="sm" mt={4} className="u-white-space-pre-wrap">{m.text}</Text>
              </Paper>
            ))}
          </Stack>
        )}

        {t.status !== 'closed'
          ? (
            <Group gap="xs" wrap="nowrap" align="flex-end">
              <TextInput
                flex={1}
                aria-label={`Reply to ticket #${t.id}`}
                placeholder="Add a follow-up message to staff…"
                value={reply}
                disabled={sending}
                onChange={e => setReply(e.currentTarget.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <Button variant="default" loading={sending} disabled={!reply.trim()} onClick={send}>Reply</Button>
            </Group>
          )
          : (
            <Text size="xs" c="dimmed" fs="italic">
              This ticket is closed. Submit a new form if you have further inquiries.
            </Text>
          )}
      </Stack>
    </Paper>
  );
}

// ─────────── Forms & Tickets ───────────
export function FormsPage() {
  const [tab, setTab] = useState<'create' | 'history'>('create');
  const { data: tickets, setData: setTickets, loading, error, reload } = useApi<Row[]>('/member/tickets', [], asList);

  // Poll for staff replies while the tab is visible; cleared on unmount.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload({ quiet: true });
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  const updateMessages = (id: number, messages: Row[]) => setTickets(prev => prev.map(t => t.id === id
    ? { ...t, messages, status: t.status === 'resolved' ? 'open' : t.status }
    : t));

  return (
    <>
      <PageHeader
        title="Forms & Support Tickets"
        subtitle="Submit player reports, officer conduct inquiries, anonymous feedback, or operational requests."
      />

      <SegmentedControl
        mb="md"
        value={tab}
        onChange={value => setTab(value as 'create' | 'history')}
        aria-label="Tickets view"
        data={[
          { value: 'create', label: '+ New Form / Ticket' },
          { value: 'history', label: `My Submitted Tickets (${tickets.length})` },
        ]}
      />

      {tab === 'create'
        ? <NewTicketForm onCreated={() => { reload({ quiet: true }); setTab('history'); }} />
        : <>
          {error && <LoadError error={error} retry={reload} title="Could not load your tickets" />}
          {loading && !tickets.length
            ? <Loading label="Loading your tickets…" />
            : tickets.length
              ? <Stack gap="md">
                {tickets.map(t => (
                  <TicketCard key={t.id} ticket={t} onMessages={messages => updateMessages(t.id, messages)} />
                ))}
              </Stack>
              : !error && (
                <EmptyState
                  title="No submitted forms or tickets"
                  action={<Button leftSection={<LuPlus />} onClick={() => setTab('create')}>Create a ticket</Button>}
                >
                  You haven't submitted any player reports, officer inquiries, or support tickets yet.
                </EmptyState>
              )}
        </>}
    </>
  );
}

