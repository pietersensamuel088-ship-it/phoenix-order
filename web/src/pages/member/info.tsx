import React, { useState } from 'react';
import {
  Avatar, Badge, Box, Group, Paper, Stack, Table, Text, TextInput, Timeline, Title,
} from '@mantine/core';
import { LuActivity, LuSearch } from 'react-icons/lu';
import { Row } from '../../lib/api';
import { date, presenceLabels, presenceOf, pretty } from '../../lib/format';
import { EmptyState, PageHeader } from '../../components/common/blocks';
import { ListState } from '../../components/common/feedback';
import { PresenceIndicator } from '../../components/common/presence';
import { useList } from '../../hooks/useApi';

// ─────────── Roster ───────────
export function RosterPage() {
  const { data: rows, loading, error, reload } = useList('/member/roster');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const filtered = rows.filter(m => !query || `${m.display_name} ${m.username}`.toLowerCase().includes(query));

  return <>
    <PageHeader title="Roster" subtitle="Active Phoenix Order members synced from Discord." />
    <TextInput
      aria-label="Search members"
      placeholder="Search members…"
      leftSection={<LuSearch />}
      value={q}
      onChange={e => setQ(e.currentTarget.value)}
      mb="md"
      maw={360}
    />
    <ListState
      loading={loading}
      error={error}
      empty={!rows.length}
      reload={reload}
      loadingLabel="Loading the roster…"
      emptyTitle="No members found"
    >
      {filtered.length
        ? <Paper radius="md" p={0}>
          <Table.ScrollContainer minWidth={560}>
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Member</Table.Th>
                  <Table.Th>Rank</Table.Th>
                  <Table.Th>Status</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {filtered.map(m => {
                  const status = presenceOf(m);
                  return (
                    <Table.Tr key={m.discord_id}>
                      <Table.Td>
                        <Group gap="sm" wrap="nowrap">
                          <PresenceIndicator status={status} size={10} offset={4}>
                            <Avatar src={m.avatar_url || null} size={36} radius="xl" alt={`${m.display_name}'s avatar`} />
                          </PresenceIndicator>
                          <Box miw={0}>
                            <Text size="sm" fw={600} truncate>{m.display_name}</Text>
                            <Text size="xs" c="dimmed" truncate>@{m.username}</Text>
                          </Box>
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        {m.rank?.name
                          ? <Badge variant="light">{m.rank.name}</Badge>
                          : <Text size="sm" c="dimmed">Unranked</Text>}
                      </Table.Td>
                      <Table.Td>
                        <Group gap={6}>
                          <Text size="sm">{presenceLabels[status] || presenceLabels.offline}</Text>
                          {m.on_loa && <Badge size="sm" color="blue" variant="light">On LOA</Badge>}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
        : <EmptyState title="No members found">No one matches “{q}”.</EmptyState>}
    </ListState>
  </>;
}

// ─────────── Rank hierarchy ───────────
export function RanksPage({ currentRoleId }: { currentRoleId?: string }) {
  const { data: rows, loading, error, reload } = useList('/member/ranks');
  return <>
    <PageHeader title="Rank Hierarchy" subtitle="The Phoenix Order chain of command, highest rank first." />
    <ListState
      loading={loading}
      error={error}
      empty={!rows.length}
      reload={reload}
      loadingLabel="Loading ranks…"
      emptyTitle="No ranks configured yet"
    >
      <Stack gap="xs">
        {rows.map(r => {
          const mine = r.role_id === currentRoleId;
          return (
            <Paper
              key={r.role_id}
              p="md"
              radius="md"
              style={mine ? { borderColor: 'var(--mantine-color-ember-5)' } : undefined}
              aria-current={mine ? 'true' : undefined}
            >
              <Group justify="space-between" wrap="wrap" gap="xs">
                <Text fw={700}>{r.name}</Text>
                <Group gap={6}>
                  {r.staff_access && <Badge size="sm" color="yellow" variant="light">Staff access</Badge>}
                  {mine && <Badge size="sm">You</Badge>}
                </Group>
              </Group>
              <Text size="xs" c="dimmed" mt={2}>Position {r.position}</Text>
            </Paper>
          );
        })}
      </Stack>
    </ListState>
  </>;
}

// ─────────── My activity ───────────
export function HistoryPage() {
  const { data: rows, loading, error, reload } = useList('/member/audits');
  return <>
    <PageHeader
      title="My Activity"
      subtitle="Logins and actions taken on your account. These events are also posted to Discord."
    />
    <ListState
      loading={loading}
      error={error}
      empty={!rows.length}
      reload={reload}
      loadingLabel="Loading your activity…"
      emptyTitle="No activity yet"
      emptyText="No activity recorded on your account yet."
    >
      <Paper p="md" radius="md">
        <Timeline bulletSize={22} lineWidth={2}>
          {rows.map(r => (
            <Timeline.Item key={r.id} bullet={<LuActivity size={12} />} title={pretty(String(r.action || ''))}>
              <Text size="sm" c={r.reason ? undefined : 'dimmed'}>{r.reason || 'No reason recorded'}</Text>
              <Text size="xs" c="dimmed" mt={4}>{date(r.at)} · {r.id}</Text>
            </Timeline.Item>
          ))}
        </Timeline>
      </Paper>
    </ListState>
  </>;
}

/** Title + body + published date cards, used by announcements and meeting notes. */
function PostList({ rows }: { rows: Row[] }) {
  return <Stack gap="sm">
    {rows.map(r => (
      <Paper key={r.id} p="md" radius="md" component="article">
        <Title order={4}>{r.title}</Title>
        <Text size="xs" c="dimmed" mb="xs">{date(r.published_at)}</Text>
        <Text size="sm" className="u-white-space-pre-wrap">{r.body}</Text>
      </Paper>
    ))}
  </Stack>;
}

// ─────────── Announcements ───────────
export function AnnouncementsPage() {
  const { data: rows, loading, error, reload } = useList('/member/announcements');
  return <>
    <PageHeader title="Announcements" subtitle="Latest published clan announcements." />
    <ListState
      loading={loading}
      error={error}
      empty={!rows.length}
      reload={reload}
      loadingLabel="Loading announcements…"
      emptyTitle="No announcements yet"
    >
      <PostList rows={rows} />
    </ListState>
  </>;
}

// ─────────── Meeting Notes ───────────
export function MeetingsPage() {
  const { data: rows, loading, error, reload } = useList('/member/meetings');
  return <>
    <PageHeader title="Meeting Notes" subtitle="Published clan meeting summaries." />
    <ListState
      loading={loading}
      error={error}
      empty={!rows.length}
      reload={reload}
      loadingLabel="Loading meeting notes…"
      emptyTitle="No meeting notes published yet"
    >
      <PostList rows={rows} />
    </ListState>
  </>;
}
