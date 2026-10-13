import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Anchor,
  Avatar,
  Badge,
  Box,
  Button,
  Code,
  Divider,
  Group,
  Modal,
  Pagination,
  Paper,
  ScrollArea,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Timeline,
  Title,
} from '@mantine/core';
import {
  LuClock,
  LuExternalLink,
  LuFileText,
  LuFilter,
  LuHistory,
  LuLock,
  LuMessageSquare,
  LuPaperclip,
  LuRefreshCw,
  LuSearch,
  LuShieldAlert,
  LuTicket,
  LuUser,
} from 'react-icons/lu';
import { api, Row } from '../lib/api';
import { notify } from '../app/ui';
import { date } from '../lib/format';
import { EmptyState, Eyebrow, PageHeader as Header } from '../components/common/blocks';

const PRIORITY_COLOR: Record<string, string> = {
  Low: 'blue',
  Medium: 'orange',
  High: 'yellow',
  Critical: 'red',
};

const STATUS_COLOR: Record<string, string> = {
  open: 'teal',
  close_pending: 'yellow',
  closed: 'gray',
};

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  close_pending: 'Closure Pending',
  closed: 'Closed & Archived',
};

const HISTORY_EVENT_LABEL: Record<string, string> = {
  created: 'Ticket Opened',
  claimed: 'Ticket Claimed',
  claim_released: 'Claim Released',
  priority_changed: 'Priority Changed',
  member_added: 'Member Added',
  member_removed: 'Member Removed',
  notes_thread_created: 'Private Staff Notes Thread Created',
  close_requested: 'Closure Requested',
  close_cancelled: 'Pending Closure Cancelled',
  closed: 'Transcript Archived & Ticket Closed',
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function MessageCard({ msg, isPrivateNote = false }: { msg: Row; isPrivateNote?: boolean }) {
  const attachments: Row[] = Array.isArray(msg.attachments) ? msg.attachments : [];
  const embeds: Row[] = Array.isArray(msg.embeds) ? msg.embeds : [];
  return (
    <Paper
      p="sm"
      radius="sm"
      withBorder
      style={{
        borderLeft: isPrivateNote
          ? '3px solid #f59e0b'
          : msg.is_staff
            ? '3px solid #ff5a1f'
            : msg.is_bot
              ? '3px solid #6366f1'
              : '3px solid rgba(255,255,255,0.12)',
        background: isPrivateNote ? 'rgba(245, 158, 11, 0.06)' : undefined,
      }}
    >
      <Group justify="space-between" align="flex-start" wrap="nowrap" mb={6}>
        <Group gap="xs" wrap="nowrap">
          <Avatar src={msg.author_avatar || null} size={28} radius="xl" color={msg.is_staff ? 'ember' : 'gray'}>
            {(msg.author_display_name || msg.author_name || '?').slice(0, 2).toUpperCase()}
          </Avatar>
          <Box>
            <Group gap={6}>
              <Text size="sm" fw={700}>
                {msg.author_display_name || msg.author_name || 'Unknown'}
              </Text>
              <Text size="xs" c="dimmed">
                @{msg.author_name} · <Code fz={10}>{msg.author_id}</Code>
              </Text>
              {msg.is_staff && (
                <Badge size="xs" color="ember" variant="light">
                  Staff
                </Badge>
              )}
              {msg.is_bot && (
                <Badge size="xs" color="indigo" variant="light">
                  Bot
                </Badge>
              )}
              {isPrivateNote && (
                <Badge size="xs" color="yellow" variant="outline">
                  Private Staff Note
                </Badge>
              )}
            </Group>
          </Box>
        </Group>
        <Group gap={6} wrap="nowrap">
          <Text size="xs" c="dimmed">
            {date(msg.created_at)}
          </Text>
          {msg.edited_at && (
            <Badge size="xs" variant="outline" color="gray">
              edited
            </Badge>
          )}
        </Group>
      </Group>

      {msg.content ? (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }} pl={36}>
          {msg.content}
        </Text>
      ) : (
        !attachments.length &&
        !embeds.length && (
          <Text size="xs" c="dimmed" fs="italic" pl={36}>
            (No text content)
          </Text>
        )
      )}

      {embeds.length > 0 && (
        <Stack gap={4} mt="xs" pl={36}>
          {embeds.map((emb, i) => (
            <Paper key={i} p="xs" radius="xs" withBorder>
              {emb.title && (
                <Text size="xs" fw={700}>
                  {emb.title}
                </Text>
              )}
              {emb.description && (
                <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-wrap' }}>
                  {emb.description}
                </Text>
              )}
            </Paper>
          ))}
        </Stack>
      )}

      {attachments.length > 0 && (
        <Group gap="xs" mt="xs" pl={36}>
          {attachments.map((att, idx) => (
            <Paper key={idx} px="xs" py={4} radius="xs" withBorder>
              <Group gap={6} wrap="nowrap">
                <LuPaperclip size={13} />
                <Anchor href={att.url || att.proxy_url} target="_blank" rel="noopener noreferrer" size="xs" fw={600}>
                  {att.filename || `attachment-${idx + 1}`}
                </Anchor>
                {att.size ? (
                  <Text size="xs" c="dimmed">
                    ({formatBytes(Number(att.size))})
                  </Text>
                ) : null}
                <LuExternalLink size={11} />
              </Group>
            </Paper>
          ))}
        </Group>
      )}
    </Paper>
  );
}

export function TicketTranscriptsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [stats, setStats] = useState<Row>({});
  const [ticketTypes, setTicketTypes] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  // Filters
  const [q, setQ] = useState('');
  const [ticketIdFilter, setTicketIdFilter] = useState('');
  const [creatorFilter, setCreatorFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Detail modal state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [msgSearch, setMsgSearch] = useState('');
  const [msgPage, setMsgPage] = useState(1);
  const [activeTab, setActiveTab] = useState<string | null>('conversation');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('page_size', '20');
      if (q.trim()) params.set('q', q.trim());
      if (ticketIdFilter.trim()) params.set('ticket_id', ticketIdFilter.trim());
      if (creatorFilter.trim()) params.set('creator', creatorFilter.trim());
      if (typeFilter && typeFilter !== 'all') params.set('type_key', typeFilter);
      if (priorityFilter && priorityFilter !== 'all') params.set('priority', priorityFilter);
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);

      const res: Row = await api(`/discord-tickets/transcripts?${params.toString()}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.total_pages || 1);
      setStats(res.stats || {});
      if (Array.isArray(res.ticket_types)) setTicketTypes(res.ticket_types);
    } catch (e: any) {
      notify.error(e.message || 'Could not load Discord ticket transcripts.');
    } finally {
      setLoading(false);
    }
  }, [page, q, ticketIdFilter, creatorFilter, typeFilter, priorityFilter, statusFilter]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const loadDetail = useCallback(
    async (idOrCode: string, search = msgSearch, mPage = msgPage) => {
      setDetailLoading(true);
      try {
        const params = new URLSearchParams();
        params.set('msg_page', String(mPage));
        params.set('msg_page_size', '50');
        if (search.trim()) params.set('msg_search', search.trim());
        const res: Row = await api(`/discord-tickets/transcripts/${encodeURIComponent(idOrCode)}?${params.toString()}`);
        setDetail(res);
      } catch (e: any) {
        notify.error(e.message || 'Could not load ticket transcript.');
      } finally {
        setDetailLoading(false);
      }
    },
    [msgSearch, msgPage]
  );

  const openTranscript = (idOrCode: string) => {
    setSelectedId(idOrCode);
    setMsgSearch('');
    setMsgPage(1);
    setActiveTab('conversation');
    loadDetail(idOrCode, '', 1);
  };

  const resetFilters = () => {
    setQ('');
    setTicketIdFilter('');
    setCreatorFilter('');
    setTypeFilter('all');
    setPriorityFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  return (
    <>
      <Header
        title="Discord Ticket Transcripts"
        subtitle="Administrator-only archive of Discord ticket conversations, separated private staff notes, and claim/priority/closure history."
        actions={
          <Button variant="default" leftSection={<LuRefreshCw />} loading={loading} onClick={loadList}>
            Refresh Archive
          </Button>
        }
      />

      <Stack gap="lg">
        {/* KPI Summary Cards */}
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="md">
          <Paper p="md" radius="md">
            <Eyebrow>Total Tickets</Eyebrow>
            <Title order={2} mt={4}>
              {stats.total_tickets ?? 0}
            </Title>
            <Text size="xs" c="dimmed">
              All Discord tickets created
            </Text>
          </Paper>
          <Paper p="md" radius="md">
            <Eyebrow>Archived Transcripts</Eyebrow>
            <Title order={2} mt={4} c="ember">
              {stats.archived_transcripts_count ?? 0}
            </Title>
            <Text size="xs" c="dimmed">
              Permanently stored in database
            </Text>
          </Paper>
          <Paper p="md" radius="md">
            <Eyebrow>Open Tickets</Eyebrow>
            <Title order={2} mt={4} c="teal">
              {stats.open_count ?? 0}
            </Title>
            <Text size="xs" c="dimmed">
              Active in Discord right now
            </Text>
          </Paper>
          <Paper p="md" radius="md">
            <Eyebrow>Closure Pending</Eyebrow>
            <Title order={2} mt={4} c="yellow">
              {stats.close_pending_count ?? 0}
            </Title>
            <Text size="xs" c="dimmed">
              Countdown timer running
            </Text>
          </Paper>
        </SimpleGrid>

        {/* Search & Filter Bar */}
        <Paper p="md" radius="md">
          <Stack gap="sm">
            <Group justify="space-between">
              <Group gap="xs">
                <LuFilter size={15} />
                <Eyebrow>Search & Filter Transcripts</Eyebrow>
              </Group>
              <Button variant="subtle" size="xs" color="gray" onClick={resetFilters}>
                Clear Filters
              </Button>
            </Group>

            <SimpleGrid cols={{ base: 1, sm: 2, lg: 6 }} spacing="sm">
              <TextInput
                placeholder="Search messages, reasons, notes…"
                leftSection={<LuSearch size={14} />}
                value={q}
                onChange={e => {
                  setQ(e.currentTarget.value);
                  setPage(1);
                }}
              />
              <TextInput
                placeholder="Ticket ID (e.g. ticket-0001)"
                leftSection={<LuTicket size={14} />}
                value={ticketIdFilter}
                onChange={e => {
                  setTicketIdFilter(e.currentTarget.value);
                  setPage(1);
                }}
              />
              <TextInput
                placeholder="Creator name or Discord ID"
                leftSection={<LuUser size={14} />}
                value={creatorFilter}
                onChange={e => {
                  setCreatorFilter(e.currentTarget.value);
                  setPage(1);
                }}
              />
              <Select
                data={[
                  { value: 'all', label: 'All Ticket Types' },
                  ...ticketTypes.map(t => ({ value: String(t.key), label: String(t.name) })),
                ]}
                value={typeFilter}
                onChange={val => {
                  setTypeFilter(val || 'all');
                  setPage(1);
                }}
              />
              <Select
                data={[
                  { value: 'all', label: 'All Priorities' },
                  { value: 'Low', label: 'Low Priority' },
                  { value: 'Medium', label: 'Medium Priority' },
                  { value: 'High', label: 'High Priority' },
                  { value: 'Critical', label: 'Critical Priority' },
                ]}
                value={priorityFilter}
                onChange={val => {
                  setPriorityFilter(val || 'all');
                  setPage(1);
                }}
              />
              <Select
                data={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'closed', label: 'Closed & Archived' },
                  { value: 'close_pending', label: 'Closure Pending' },
                  { value: 'open', label: 'Open' },
                ]}
                value={statusFilter}
                onChange={val => {
                  setStatusFilter(val || 'all');
                  setPage(1);
                }}
              />
            </SimpleGrid>
          </Stack>
        </Paper>

        {/* Transcripts Table */}
        <Paper p="md" radius="md">
          {items.length === 0 ? (
            <EmptyState title="No Discord ticket transcripts match your filters">
              {loading
                ? 'Loading ticket transcripts…'
                : 'When tickets are opened and closed in Discord via /ticket, their transcripts will appear here.'}
            </EmptyState>
          ) : (
            <Stack gap="md">
              <Table.ScrollContainer minWidth={960}>
                <Table verticalSpacing="sm" highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Ticket ID</Table.Th>
                      <Table.Th>Type</Table.Th>
                      <Table.Th>Creator</Table.Th>
                      <Table.Th>Priority</Table.Th>
                      <Table.Th>Claimed By</Table.Th>
                      <Table.Th>Status</Table.Th>
                      <Table.Th>Messages / Notes</Table.Th>
                      <Table.Th>Created / Closed</Table.Th>
                      <Table.Th>Closure Reason</Table.Th>
                      <Table.Th />
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {items.map(row => (
                      <Table.Tr key={row.id}>
                        <Table.Td>
                          <Code fw={700}>{row.ticket_code}</Code>
                        </Table.Td>
                        <Table.Td>
                          <Badge variant="light" color="ember">
                            {row.type_name}
                          </Badge>
                        </Table.Td>
                        <Table.Td>
                          <Group gap="xs" wrap="nowrap">
                            <Avatar src={row.creator_avatar || null} size={24} radius="xl">
                              {(row.creator_name || '?').slice(0, 2).toUpperCase()}
                            </Avatar>
                            <Box>
                              <Text size="sm" fw={600} lh={1.2}>
                                {row.creator_name}
                              </Text>
                              <Text size="xs" c="dimmed">
                                {row.creator_id}
                              </Text>
                            </Box>
                          </Group>
                        </Table.Td>
                        <Table.Td>
                          <Badge color={PRIORITY_COLOR[row.priority] || 'gray'} variant="light">
                            {row.priority}
                          </Badge>
                        </Table.Td>
                        <Table.Td>
                          {row.claimed_by_name ? (
                            <Text size="sm">{row.claimed_by_name}</Text>
                          ) : (
                            <Text size="xs" c="dimmed">
                              Unclaimed
                            </Text>
                          )}
                        </Table.Td>
                        <Table.Td>
                          <Badge color={STATUS_COLOR[row.status] || 'gray'} variant="outline">
                            {STATUS_LABEL[row.status] || row.status}
                          </Badge>
                        </Table.Td>
                        <Table.Td>
                          <Group gap={6}>
                            <Badge size="xs" variant="light" color="gray">
                              {row.message_count || 0} msgs
                            </Badge>
                            {(row.notes_count || 0) > 0 && (
                              <Badge size="xs" variant="light" color="yellow">
                                {row.notes_count} private notes
                              </Badge>
                            )}
                          </Group>
                        </Table.Td>
                        <Table.Td>
                          <Text size="xs">{date(row.created_at)}</Text>
                          {row.closed_at && (
                            <Text size="xs" c="dimmed">
                              Closed {date(row.closed_at)}
                            </Text>
                          )}
                        </Table.Td>
                        <Table.Td maw={220}>
                          <Text size="xs" c="dimmed" lineClamp={2}>
                            {row.close_reason || '—'}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Button
                            size="xs"
                            variant="light"
                            color="ember"
                            leftSection={<LuFileText size={13} />}
                            onClick={() => openTranscript(row.ticket_code)}
                          >
                            Transcript
                          </Button>
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>

              <Group justify="space-between">
                <Text size="xs" c="dimmed">
                  Showing {items.length} of {total} ticket(s)
                </Text>
                {totalPages > 1 && <Pagination total={totalPages} value={page} onChange={setPage} size="sm" />}
              </Group>
            </Stack>
          )}
        </Paper>
      </Stack>

      {/* Transcript Viewer Modal */}
      <Modal
        opened={!!selectedId}
        onClose={() => {
          setSelectedId(null);
          setDetail(null);
        }}
        title={
          <Group gap="xs">
            <LuFileText />
            <Text fw={700}>
              Discord Ticket Transcript — <Code>{detail?.ticket_code || selectedId}</Code>
            </Text>
            {detail?.priority && (
              <Badge color={PRIORITY_COLOR[detail.priority] || 'gray'} size="sm">
                {detail.priority}
              </Badge>
            )}
            {detail?.status && (
              <Badge color={STATUS_COLOR[detail.status] || 'gray'} variant="outline" size="sm">
                {STATUS_LABEL[detail.status] || detail.status}
              </Badge>
            )}
          </Group>
        }
        size="85%"
        scrollAreaComponent={ScrollArea.Autosize}
      >
        {detailLoading && !detail ? (
          <Text c="dimmed" py="xl">
            Loading transcript…
          </Text>
        ) : detail ? (
          <Stack gap="md">
            {/* Ticket Metadata Summary */}
            <Paper p="md" radius="sm" withBorder>
              <SimpleGrid cols={{ base: 2, sm: 3, md: 6 }} spacing="sm">
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase">
                    Ticket ID
                  </Text>
                  <Text fw={700} size="sm">
                    {detail.ticket_code} (#{detail.ticket_number})
                  </Text>
                </Box>
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase">
                    Type
                  </Text>
                  <Text fw={700} size="sm">
                    {detail.type_name}
                  </Text>
                </Box>
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase">
                    Creator
                  </Text>
                  <Text fw={700} size="sm">
                    {detail.creator_name}
                  </Text>
                  <Code fz={10}>{detail.creator_id}</Code>
                </Box>
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase">
                    Claimed By
                  </Text>
                  <Text fw={700} size="sm">
                    {detail.claimed_by_name || 'Unclaimed'}
                  </Text>
                  {detail.claimed_by_id && <Code fz={10}>{detail.claimed_by_id}</Code>}
                </Box>
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase">
                    Created
                  </Text>
                  <Text fw={600} size="xs">
                    {date(detail.created_at)}
                  </Text>
                </Box>
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase">
                    Closed
                  </Text>
                  <Text fw={600} size="xs">
                    {detail.closed_at ? date(detail.closed_at) : 'Not closed yet'}
                  </Text>
                </Box>
              </SimpleGrid>

              {detail.close_reason && (
                <>
                  <Divider my="sm" />
                  <Group gap="xs">
                    <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                      Closure Reason:
                    </Text>
                    <Text size="sm">{detail.close_reason}</Text>
                    {detail.close_requested_by_name && (
                      <Badge size="xs" variant="outline" color="gray">
                        Requested by {detail.close_requested_by_name}
                      </Badge>
                    )}
                  </Group>
                </>
              )}
            </Paper>

            <Tabs value={activeTab} onChange={setActiveTab}>
              <Tabs.List>
                <Tabs.Tab value="conversation" leftSection={<LuMessageSquare size={14} />}>
                  Ticket Conversation ({detail.messages?.length || 0})
                </Tabs.Tab>
                <Tabs.Tab value="staff_notes" leftSection={<LuLock size={14} />} color="yellow">
                  Private Staff Notes ({detail.staff_notes_messages?.length || 0})
                </Tabs.Tab>
                <Tabs.Tab value="history" leftSection={<LuHistory size={14} />}>
                  Claim, Priority & Closure History ({detail.history?.length || 0})
                </Tabs.Tab>
              </Tabs.List>

              {/* Tab 1: Conversation Messages */}
              <Tabs.Panel value="conversation" pt="md">
                <Stack gap="sm">
                  <Group justify="space-between">
                    <TextInput
                      placeholder="Filter messages by content, author, or attachment filename…"
                      leftSection={<LuSearch size={14} />}
                      style={{ flex: 1 }}
                      value={msgSearch}
                      onChange={e => {
                        const nextSearch = e.currentTarget.value;
                        setMsgSearch(nextSearch);
                        setMsgPage(1);
                        if (selectedId) loadDetail(selectedId, nextSearch, 1);
                      }}
                    />
                    {detail.paginated_messages?.total_pages > 1 && (
                      <Pagination
                        size="sm"
                        total={detail.paginated_messages.total_pages}
                        value={msgPage}
                        onChange={p => {
                          setMsgPage(p);
                          if (selectedId) loadDetail(selectedId, msgSearch, p);
                        }}
                      />
                    )}
                  </Group>

                  {(detail.paginated_messages?.items || detail.messages || []).length === 0 ? (
                    <Paper p="lg" radius="sm" withBorder>
                      <Text size="sm" c="dimmed" ta="center">
                        {detail.status === 'closed'
                          ? 'No messages matched your search in this transcript.'
                          : 'This ticket is still open. The full message transcript is permanently captured when the ticket closes.'}
                      </Text>
                    </Paper>
                  ) : (
                    <Stack gap="xs">
                      {(detail.paginated_messages?.items || detail.messages || []).map((msg: Row, i: number) => (
                        <MessageCard key={msg.id || i} msg={msg} />
                      ))}
                    </Stack>
                  )}
                </Stack>
              </Tabs.Panel>

              {/* Tab 2: Separated Private Staff Notes (Admin Only) */}
              <Tabs.Panel value="staff_notes" pt="md">
                <Stack gap="sm">
                  <Alert
                    color="yellow"
                    icon={<LuShieldAlert />}
                    title="Administrator-Only — Private Staff Notes Thread (/ticket notes)"
                  >
                    These messages were posted inside the ticket&apos;s private staff-only thread. They are stored and displayed separately from the member&apos;s ticket conversation and are restricted strictly to authorized website administrators.
                  </Alert>

                  {(detail.staff_notes_messages || []).length === 0 ? (
                    <Paper p="lg" radius="sm" withBorder>
                      <Text size="sm" c="dimmed" ta="center">
                        No private staff notes were recorded for this ticket.
                      </Text>
                    </Paper>
                  ) : (
                    <Stack gap="xs">
                      {(detail.staff_notes_messages || []).map((nmsg: Row, i: number) => (
                        <MessageCard key={nmsg.id || i} msg={nmsg} isPrivateNote />
                      ))}
                    </Stack>
                  )}
                </Stack>
              </Tabs.Panel>

              {/* Tab 3: Claim, Priority & Closure History */}
              <Tabs.Panel value="history" pt="md">
                {(detail.history || []).length === 0 ? (
                  <Text size="sm" c="dimmed">
                    No history events recorded.
                  </Text>
                ) : (
                  <Timeline active={(detail.history || []).length - 1} bulletSize={24} lineWidth={2}>
                    {(detail.history || []).map((ev: Row, idx: number) => {
                      const d = ev.details || {};
                      return (
                        <Timeline.Item
                          key={idx}
                          bullet={<LuClock size={12} />}
                          title={HISTORY_EVENT_LABEL[ev.type] || ev.type}
                        >
                          <Text size="xs" c="dimmed">
                            By <Text span fw={600}>{ev.actor_name || 'System'}</Text>{' '}
                            {ev.actor_id ? <Code fz={10}>{ev.actor_id}</Code> : null} · {date(ev.timestamp)}
                          </Text>
                          {d.from && d.to && (
                            <Text size="xs" mt={2}>
                              Priority: <Badge size="xs">{d.from}</Badge> → <Badge size="xs">{d.to}</Badge>
                            </Text>
                          )}
                          {d.reason && (
                            <Text size="xs" mt={2}>
                              Reason: {d.reason}
                            </Text>
                          )}
                          {d.delay_label && (
                            <Text size="xs" mt={2}>
                              Delay: {d.delay_label}
                            </Text>
                          )}
                          {d.member_name && (
                            <Text size="xs" mt={2}>
                              Member: {d.member_name} ({d.member_id})
                            </Text>
                          )}
                        </Timeline.Item>
                      );
                    })}
                  </Timeline>
                )}
              </Tabs.Panel>
            </Tabs>
          </Stack>
        ) : null}
      </Modal>
    </>
  );
}
