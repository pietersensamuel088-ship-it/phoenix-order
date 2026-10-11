import React, { useMemo, useRef, useState } from 'react';
import { Avatar, Badge, Box, Button, Group, Paper, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';
import { Select } from '../components/common/select';
import { date, pretty } from '../lib/format';
import { EmptyState, PageHeader as Header, StatGrid } from '../components/common/blocks';

const TICKET_CATEGORIES: Record<string, { label: string; icon: string }> = {
  report_player: { label: 'Report Player', icon: '🚨' },
  report_officer: { label: 'Report Officer', icon: '🛡️' },
  anonymous: { label: 'Anonymous Feedback', icon: '🕵️' },
  general_ticket: { label: 'General Support', icon: '💬' },
  suggestion: { label: 'Suggestion', icon: '💡' },
  custom_request: { label: 'Custom Request', icon: '📋' },
};

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Categories' },
  { value: 'report_player', label: 'Report Player' },
  { value: 'report_officer', label: 'Report Officer' },
  { value: 'anonymous', label: 'Anonymous Feedback' },
  { value: 'general_ticket', label: 'General Support' },
  { value: 'suggestion', label: 'Suggestions' },
  { value: 'custom_request', label: 'Custom Requests' },
];
const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];
const STATUS_COLORS: Record<string, string> = { open: 'blue', in_progress: 'yellow', resolved: 'teal', closed: 'red' };

function Entity({ label, avatar, placeholder, name, sub }: { label: string; avatar?: string | null; placeholder: string; name: React.ReactNode; sub: React.ReactNode }) {
  return (
    <Box>
      <Text size="xs" c="dimmed" tt="uppercase" fw={700} mb={6} className="u-letter-spacing-1px">{label}</Text>
      <Group gap="sm" wrap="nowrap">
        <Avatar src={avatar || null} alt="" radius="xl" size={36}>{placeholder}</Avatar>
        <Box miw={0}>
          <Text size="sm" fw={700} truncate>{name}</Text>
          <Text size="xs" c="dimmed" truncate>{sub}</Text>
        </Box>
      </Group>
    </Box>
  );
}

export function TicketsPage({ rows, canAdmin, reload }: { rows: Row[]; canAdmin: boolean; reload: () => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [replyText, setReplyText] = useState<Record<number, string>>({});
  const [notesText, setNotesText] = useState<Record<number, string>>({});
  const [editingNotes, setEditingNotes] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  // Synchronous guard: state updates are async, so a fast double click / double Enter could slip past `busy`.
  const inFlight = useRef(new Set<number>());

  const filtered = useMemo(() => {
    if (!Array.isArray(rows)) return [];
    return rows.filter(t => {
      if (category !== 'all' && t.category !== category) return false;
      if (status !== 'all' && t.status !== status) return false;
      if (!query) return true;
      const q = query.toLowerCase();
      const text = `${t.id} ${t.title} ${t.description} ${t.target_name || ''} ${t.target_id || ''} ${t.author?.display_name || ''} ${t.author?.username || ''} ${t.author_id || ''}`;
      return text.toLowerCase().includes(q);
    });
  }, [rows, query, category, status]);

  /** Runs one request per ticket at a time; returns without doing anything if that ticket is already busy. */
  const withTicket = async (ticketId: number, work: () => Promise<void>) => {
    if (inFlight.current.has(ticketId)) return;
    inFlight.current.add(ticketId);
    setBusy(ticketId);
    try {
      await work();
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      inFlight.current.delete(ticketId);
      setBusy(current => (current === ticketId ? null : current));
    }
  };

  const sendStaffReply = (ticketId: number) => {
    const text = (replyText[ticketId] || '').trim();
    if (!text) return;
    return withTicket(ticketId, async () => {
      await api(`/admin/tickets/${ticketId}/reply`, { method: 'POST', body: JSON.stringify({ text }) });
      notify.success('Staff reply posted.');
      setReplyText(prev => ({ ...prev, [ticketId]: '' }));
      reload();
    });
  };

  const updateStatus = (ticketId: number, nextStatus: string, notes?: string) => withTicket(ticketId, async () => {
    await api(`/admin/tickets/${ticketId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus, staff_notes: notes !== undefined ? notes : null }),
    });
    notify.success(`Ticket #${ticketId} marked ${pretty(nextStatus)}.`);
    setEditingNotes(null);
    reload();
  });

  const deleteTicket = async (ticketId: number) => {
    if (inFlight.current.has(ticketId)) return;
    if (!await confirmAction({ title: `Delete ticket #${ticketId}?`, message: 'This record will be permanently deleted.', confirmLabel: 'Delete ticket', danger: true })) return;
    return withTicket(ticketId, async () => {
      await api(`/admin/tickets/${ticketId}`, { method: 'DELETE' });
      notify.success('Ticket deleted.');
      reload();
    });
  };

  const list = Array.isArray(rows) ? rows : [];
  const openCount = list.filter(r => r.status === 'open' || r.status === 'in_progress').length;
  const reportCount = list.filter(r => r.category === 'report_player' || r.category === 'report_officer').length;
  const anonCount = list.filter(r => r.is_anonymous).length;

  return (
    <>
      <Header title="Forms & Tickets" subtitle="Manage player reports, officer misconduct inquiries, and member support tickets." />
      <StatGrid stats={[
        { label: 'Total Forms', value: list.length },
        { label: 'Open / In Review', value: openCount },
        { label: 'Reports', value: reportCount },
        { label: 'Anonymous', value: anonCount },
      ]} />

      <Group gap="sm" mb="md" align="flex-end" wrap="wrap">
        <TextInput
          label="Search"
          placeholder="Search title, member, reported target, ID…"
          value={query}
          onChange={e => setQuery(e.currentTarget.value)}
          w={320}
        />
        <Select label="Category" value={category} onChange={setCategory} options={CATEGORY_OPTIONS} w={220} />
        <Select label="Status" value={status} onChange={setStatus} options={STATUS_OPTIONS} w={180} />
      </Group>

      {filtered.length ? (
        <Stack gap="md">
          {filtered.map(t => {
            const cat = TICKET_CATEGORIES[t.category] || { label: pretty(t.category), icon: '✉' };
            const msgs: Row[] = Array.isArray(t.messages) ? t.messages : [];
            const isBusy = busy === t.id;
            const reply = replyText[t.id] || '';
            return (
              <Paper component="article" key={t.id} p="md" radius="md" aria-busy={isBusy}>
                <Stack gap="md">
                  <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
                    <Group gap="sm" wrap="wrap">
                      <Badge variant="light" color="gray" tt="none">{cat.icon} {cat.label}</Badge>
                      <Text fw={700}>#{t.id} · {t.title}</Text>
                      <Badge variant="light" color={STATUS_COLORS[t.status] || 'gray'}>{pretty(t.status)}</Badge>
                    </Group>
                    <Text component="time" size="xs" c="dimmed">{date(t.created_at)}</Text>
                  </Group>

                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    {t.is_anonymous ? (
                      <Entity label="Submitted By" placeholder="🕵️" name="Anonymous Submitter" sub="Identity confidential" />
                    ) : t.author?.avatar_url ? (
                      <Entity
                        label="Submitted By"
                        avatar={t.author.avatar_url}
                        placeholder="PO"
                        name={t.author.display_name}
                        sub={`@${t.author.username} · ${t.author_id}`}
                      />
                    ) : (
                      <Entity
                        label="Submitted By"
                        placeholder="PO"
                        name={t.author?.display_name || `ID ${t.author_id}`}
                        sub={`@${t.author?.username || 'user'}`}
                      />
                    )}
                    {(t.target_name || t.target_id) && (
                      <Entity
                        label="Reported Target"
                        placeholder="🎯"
                        name={t.target_name || '—'}
                        sub={t.target_id ? `ID: ${t.target_id}` : 'No ID provided'}
                      />
                    )}
                  </SimpleGrid>

                  <Paper p="sm" radius="sm" bg="dark.7">
                    <Text size="xs" c="dimmed" tt="uppercase" fw={700} mb={4}>Report / Ticket Description:</Text>
                    <Text size="sm" className="u-white-space-pre-wrap">{t.description}</Text>
                  </Paper>

                  {t.staff_notes && (
                    <Paper p="sm" radius="sm" className="u-border-color-var-mantine-color-teal-8">
                      <Text size="sm" fw={700} mb={4}>Staff Resolution Notes:</Text>
                      <Text size="sm" className="u-white-space-pre-wrap">{t.staff_notes}</Text>
                    </Paper>
                  )}

                  {msgs.length > 0 && (
                    <Stack gap="xs">
                      <Text size="xs" c="dimmed" tt="uppercase" fw={700}>Conversation Thread ({msgs.length})</Text>
                      {msgs.map((m, idx) => (
                        <Paper
                          key={idx}
                          p="sm"
                          radius="sm"
                          ml={m.is_staff ? 'xl' : 0}
                          mr={m.is_staff ? 0 : 'xl'}
                          style={{ borderLeft: `3px solid var(--mantine-color-${m.is_staff ? 'ember-6' : 'dark-3'})` }}
                        >
                          <Group justify="space-between" gap="xs" mb={4}>
                            <Group gap={6}>
                              <Text size="sm" fw={700}>{m.sender_name}</Text>
                              {m.is_staff && <Badge size="xs" variant="light">Staff</Badge>}
                            </Group>
                            <Text component="time" size="xs" c="dimmed">{date(m.at)}</Text>
                          </Group>
                          <Text size="sm" className="u-white-space-pre-wrap">{m.text}</Text>
                        </Paper>
                      ))}
                    </Stack>
                  )}

                  <Group gap="xs" align="flex-end" wrap="nowrap">
                    <TextInput
                      label="Staff reply"
                      placeholder="Type official staff reply to member…"
                      flex={1}
                      value={reply}
                      onChange={e => {
                        const value = e.currentTarget.value;
                        setReplyText(prev => ({ ...prev, [t.id]: value }));
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (!isBusy) sendStaffReply(t.id);
                        }
                      }}
                    />
                    <Button type="button" loading={isBusy} disabled={!reply.trim()} onClick={() => sendStaffReply(t.id)}>
                      Send Reply
                    </Button>
                  </Group>

                  {editingNotes === t.id && (
                    <Stack gap="xs">
                      <Textarea
                        label="Staff resolution notes"
                        placeholder="Add staff resolution notes…"
                        autosize
                        minRows={3}
                        value={notesText[t.id] ?? t.staff_notes ?? ''}
                        onChange={e => {
                          const value = e.currentTarget.value;
                          setNotesText(prev => ({ ...prev, [t.id]: value }));
                        }}
                      />
                      <Group gap="xs">
                        <Button type="button" loading={isBusy} onClick={() => updateStatus(t.id, t.status, notesText[t.id] || '')}>Save Notes</Button>
                        <Button type="button" variant="default" disabled={isBusy} onClick={() => setEditingNotes(null)}>Cancel</Button>
                      </Group>
                    </Stack>
                  )}

                  <Group gap="xs" wrap="wrap">
                    {t.status !== 'in_progress' && t.status !== 'closed' && (
                      <Button type="button" variant="default" size="sm" disabled={isBusy} onClick={() => updateStatus(t.id, 'in_progress')}>
                        Mark In Review
                      </Button>
                    )}
                    {t.status !== 'resolved' && (
                      <Button type="button" variant="default" size="sm" disabled={isBusy} onClick={() => updateStatus(t.id, 'resolved')}>
                        ✓ Mark Resolved
                      </Button>
                    )}
                    {t.status !== 'closed' ? (
                      <Button type="button" color="red" size="sm" disabled={isBusy} onClick={() => updateStatus(t.id, 'closed')}>
                        Close Ticket
                      </Button>
                    ) : (
                      <Button type="button" variant="default" size="sm" disabled={isBusy} onClick={() => updateStatus(t.id, 'open')}>
                        Re-open Ticket
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="light"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => {
                        setEditingNotes(editingNotes === t.id ? null : t.id);
                        setNotesText(prev => ({ ...prev, [t.id]: t.staff_notes || '' }));
                      }}
                    >
                      {t.staff_notes ? 'Edit Notes' : '+ Add Resolution Notes'}
                    </Button>
                    {canAdmin && (
                      <Button type="button" color="red" variant="light" size="sm" disabled={isBusy} onClick={() => deleteTicket(t.id)}>
                        Delete
                      </Button>
                    )}
                  </Group>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      ) : (
        <EmptyState title="No tickets found">No submitted forms or tickets match your query.</EmptyState>
      )}
    </>
  );
}
