import React, { useMemo, useState } from 'react';
import { Accordion, Avatar, Badge, Box, Code, Group, Paper, SimpleGrid, Stack, Text, TextInput, ThemeIcon } from '@mantine/core';
import { Row } from '../lib/api';
import { Select } from '../components/common/select';
import { date, pretty } from '../lib/format';
import { EmptyState, PageHeader as Header, StatGrid } from '../components/common/blocks';

export const AUDIT_ACTION_MAP: Record<string, { label: string; icon: string; category: string; color?: string }> = {
  staff_login: { label: 'Staff Login', icon: '🔑', category: 'auth', color: '#ffb34b' },
  member_login: { label: 'Member Login', icon: '👤', category: 'auth', color: '#68b5ff' },
  promote: { label: 'Rank Elevation', icon: '↑', category: 'rank', color: '#4ade80' },
  demote: { label: 'Rank Demotion', icon: '↓', category: 'rank', color: '#f87171' },
  member_kicked: { label: 'Member Kicked', icon: '⊘', category: 'roster', color: '#ef4444' },
  member_left: { label: 'Member Left Guild', icon: '🚪', category: 'roster', color: '#94a3b8' },
  blacklist_added: { label: 'Blacklist Added', icon: '⊘', category: 'blacklist', color: '#f43f5e' },
  blacklist_updated: { label: 'Blacklist Reason Edited', icon: '✎', category: 'blacklist', color: '#fbbf24' },
  blacklist_removed: { label: 'Blacklist Removed', icon: '↺', category: 'blacklist', color: '#2dd4bf' },
  loa_started: { label: 'LOA Started', icon: '◷', category: 'loa', color: '#34d399' },
  loa_updated: { label: 'LOA Updated', icon: '✎', category: 'loa', color: '#fb923c' },
  loa_ended: { label: 'LOA Ended', icon: '✓', category: 'loa', color: '#60a5fa' },
  member_loa_request: { label: 'Self-Submitted LOA', icon: '📩', category: 'loa', color: '#a78bfa' },
  rank_configured: { label: 'Rank Hierarchy Configured', icon: '◆', category: 'rank', color: '#c084fc' },
  base_command: { label: 'Base Info Checked', icon: '⌂', category: 'base', color: '#f97316' },
  base_updated: { label: 'Base Embed Updated', icon: '⌂', category: 'base', color: '#f59e0b' },
  announcement_created: { label: 'Announcement Published', icon: '◉', category: 'announce', color: '#e879f9' },
  announcement_deleted: { label: 'Announcement Deleted', icon: '✕', category: 'announce', color: '#f87171' },
  role_change: { label: 'Discord Roles Changed', icon: '◇', category: 'roster', color: '#818cf8' },
  temp_party_granted: { label: 'Temp Party Granted', icon: '⏳', category: 'roster', color: '#a855f7' },
  temp_party_removed: { label: 'Temp Party Removed', icon: '⏱️', category: 'roster', color: '#64748b' },
  purge: { label: 'Channel Purge', icon: '🧹', category: 'admin', color: '#fb7185' },
};

export function formatAuditSummary(action: string, oldVal: any, newVal: any, actorId?: string | number | null) {
  if (action === 'promote' || action === 'demote') {
    const from = oldVal?.name || oldVal?.rank_name || (oldVal?.position != null ? `Position ${oldVal.position}` : 'Unranked');
    const to = newVal?.name || newVal?.rank_name || (newVal?.position != null ? `Position ${newVal.position}` : 'Unranked');
    return `Rank change: ${from} → ${to}`;
  }
  if (action === 'loa_started' || action === 'loa_updated' || action === 'member_loa_request') {
    const start = newVal?.starts_at ? new Date(newVal.starts_at).toLocaleDateString() : 'Now';
    const end = newVal?.ends_at ? new Date(newVal.ends_at).toLocaleDateString() : '—';
    return `Leave timeframe: ${start} to ${end}`;
  }
  if (action === 'temp_party_granted' || action === 'temp_party_removed') {
    const end = date(newVal?.expires_at);
    return action === 'temp_party_granted' ? `Until ${end}` : actorId ? 'Revoked by staff' : 'Expired';
  }
  if (action === 'blacklist_added') {
    return `SteamID64: ${newVal?.steam_id64 || '—'}${newVal?.in_game_name ? ` · In-game: ${newVal.in_game_name}` : ''}`;
  }
  if (action === 'rank_configured') {
    return `Role ID: ${newVal?.role_id || newVal?.discord_role_id} · Position: ${newVal?.position} · Staff Access: ${newVal?.staff_access ? 'Yes' : 'No'}`;
  }
  if (action === 'staff_login' || action === 'member_login') {
    return `Logged in via Discord OAuth${newVal?.rank ? ` · Current Rank: ${newVal.rank}` : ''}`;
  }
  if (action === 'base_updated' || action === 'base_command') {
    const info = newVal?.info || newVal;
    return info?.party_name ? `Party: "${info.party_name}" · Location: ${info.base_location || '—'}` : 'Base embed synced with Discord';
  }
  if (newVal && typeof newVal === 'object') {
    const entries = Object.entries(newVal).filter(([k, v]) => k !== 'diagnostics' && typeof v !== 'object' && v !== null);
    if (entries.length) {
      return entries.map(([k, v]) => `${pretty(k)}: ${v}`).join(' · ');
    }
  }
  return null;
}

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Categories' },
  { value: 'rank', label: 'Ranks & Elevations' },
  { value: 'loa', label: 'Leaves of Absence' },
  { value: 'blacklist', label: 'Blacklist' },
  { value: 'roster', label: 'Members & Roster' },
  { value: 'base', label: 'Base Information' },
  { value: 'auth', label: 'Logins & Auth' },
  { value: 'announce', label: 'Announcements' },
  { value: 'admin', label: 'Admin & Maintenance' },
  { value: 'other', label: 'Other' },
];
const STATUS_OPTIONS = [
  { value: 'all', label: 'All Delivery Statuses' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'pending', label: 'Pending / Sending' },
  { value: 'failed', label: 'Failed' },
];

/** Delivery bucket used by both the stats and the status filter, so they always agree. */
const deliveryBucket = (status?: string | null) => {
  if (!status || status === 'delivered') return 'delivered';
  if (status === 'pending' || status === 'sending') return 'pending';
  return status;
};

const metaOf = (action: string) => AUDIT_ACTION_MAP[action] || { label: pretty(action), icon: '≡', category: 'other' };

function Party({ label, person, id, fallback }: { label: string; person?: Row; id?: string; fallback: string }) {
  return (
    <Box>
      <Text size="xs" c="dimmed" tt="uppercase" fw={700} mb={6} style={{ letterSpacing: 1 }}>{label}</Text>
      <Group gap="sm" wrap="nowrap">
        <Avatar src={person?.avatar_url || null} alt="" radius="xl" size={32} />
        <Box miw={0}>
          <Text size="sm" fw={700} truncate>{person?.display_name || (id ? `Discord ID ${id}` : fallback)}</Text>
          {person?.username && <Text size="xs" c="dimmed" truncate>@{person.username}</Text>}
        </Box>
      </Group>
    </Box>
  );
}

export function AuditLogsPage({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');

  const filtered = useMemo(() => {
    return rows.filter(r => {
      const meta = metaOf(r.action);
      if (category !== 'all' && meta.category !== category) return false;
      if (status !== 'all' && deliveryBucket(r.discord_status) !== status) return false;
      if (!query) return true;
      const q = query.toLowerCase();
      const text = `${r.id} ${r.action} ${meta.label} ${r.reason || ''} ${r.actor?.display_name || ''} ${r.actor?.username || ''} ${r.actor_id || ''} ${r.target?.display_name || ''} ${r.target?.username || ''} ${r.target_id || ''}`;
      return text.toLowerCase().includes(q);
    });
  }, [rows, query, category, status]);

  const deliveredCount = rows.filter(r => deliveryBucket(r.discord_status) === 'delivered').length;
  const pendingCount = rows.filter(r => deliveryBucket(r.discord_status) === 'pending').length;
  const failedCount = rows.filter(r => r.discord_status === 'failed').length;

  return (
    <>
      <Header title="Audit log" subtitle="Real-time chronological records of staff actions, rank adjustments, Discord sync, and system events." />
      <StatGrid stats={[
        { label: 'Total Events', value: rows.length },
        { label: 'Discord Delivered', value: deliveredCount },
        { label: 'Queue Pending', value: pendingCount },
        { label: 'Failed Retries', value: failedCount },
      ]} />

      <Group gap="sm" mb="md" align="flex-end" wrap="wrap">
        <TextInput
          label="Search"
          placeholder="Search ID, action, actor, target, or reason…"
          value={query}
          onChange={e => setQuery(e.currentTarget.value)}
          w={320}
        />
        <Select label="Category" value={category} onChange={setCategory} options={CATEGORY_OPTIONS} w={220} />
        <Select label="Discord delivery" value={status} onChange={setStatus} options={STATUS_OPTIONS} w={220} />
      </Group>

      {filtered.length ? (
        <Stack gap="md">
          {filtered.map(row => {
            const meta = metaOf(row.action);
            const summary = formatAuditSummary(row.action, row.old, row.new, row.actor_id);
            const hasTechnical = row.old || row.new || row.discord_error;
            return (
              <Paper component="article" key={row.id} p="md" radius="md">
                <Stack gap="sm">
                  <Group justify="space-between" wrap="wrap" gap="xs">
                    <Group gap="sm" wrap="nowrap">
                      <ThemeIcon variant="light" color={meta.color || 'gray'} radius="xl" aria-hidden>
                        <span>{meta.icon}</span>
                      </ThemeIcon>
                      <Text fw={700} c={meta.color}>{meta.label}</Text>
                    </Group>
                    <Group gap="sm" wrap="wrap">
                      <Text size="xs" c="dimmed" ff="monospace">{row.id}</Text>
                      <Text component="time" size="xs" c="dimmed">{date(row.at)}</Text>
                      <Badge variant="light" color={row.discord_status === 'failed' ? 'red' : deliveryBucket(row.discord_status) === 'pending' ? 'yellow' : 'teal'}>
                        {row.discord_status ? pretty(row.discord_status) : 'Recorded'}
                      </Badge>
                    </Group>
                  </Group>

                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    <Party label="Initiated by" person={row.actor} id={row.actor_id} fallback="System Automated" />
                    {row.target_id && <Party label="Affected member" person={row.target} id={row.target_id} fallback="" />}
                  </SimpleGrid>

                  {row.reason && (
                    <Box>
                      <Text size="xs" c="dimmed" tt="uppercase" fw={700} style={{ letterSpacing: 1 }}>Reason</Text>
                      <Text size="sm" fs="italic">“{row.reason}”</Text>
                    </Box>
                  )}

                  {summary && (
                    <Paper p="xs" radius="sm" bg="dark.7">
                      <Text size="sm">{summary}</Text>
                    </Paper>
                  )}

                  {hasTechnical && (
                    <Accordion variant="contained" chevronPosition="left">
                      <Accordion.Item value="technical">
                        <Accordion.Control>
                          <Text size="sm">Technical data & diagnostics</Text>
                        </Accordion.Control>
                        <Accordion.Panel>
                          <Code block>{JSON.stringify({ old: row.old, new: row.new, error: row.discord_error }, null, 2)}</Code>
                        </Accordion.Panel>
                      </Accordion.Item>
                    </Accordion>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      ) : (
        <EmptyState title="No audit records match your filters">
          Try clearing your search query or selecting a different category.
        </EmptyState>
      )}
    </>
  );
}
