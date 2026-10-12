import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Avatar, Badge, Box, Button, Group, Paper, SegmentedControl, SimpleGrid, Stack, Switch, Table, Text, TextInput, ThemeIcon, Title,
} from '@mantine/core';
import {
  LuAward, LuClock, LuCrown, LuFlame, LuRefreshCw, LuSearch, LuShield, LuSwords, LuTrophy,
} from 'react-icons/lu';
import { api, Row } from '../../lib/api';
import { dateShort, presenceOf } from '../../lib/format';
import { EmptyState, Eyebrow, PageHeader } from '../../components/common/blocks';
import { ListState } from '../../components/common/feedback';
import { PresenceIndicator } from '../../components/common/presence';

type LeaderboardTab = 'overall' | 'veterans' | 'combat' | 'rank';

interface HallOfFameMember {
  discord_id: string;
  display_name: string;
  username: string;
  game_name?: string | null;
  avatar_url?: string | null;
  status: string;
  on_loa: boolean;
  joined_at?: string | null;
  days_in_gang: number;
  tenure_label: string;
  veteran_badge: { label: string; color: string };
  has_gang_role: boolean;
  has_official_rank: boolean;
  role_tier: number;
  rank?: {
    name: string;
    position: number;
    role_id: string;
    staff_access: boolean;
  } | null;
  discord_roles: Array<{ id: string; name: string; color: number }>;
  stats: {
    turf: number;
    defense: number;
    kills: number;
    payouts: number;
    weekly_reports: number;
    total_reports: number;
    combat_total: number;
    meetings_attended: number;
  };
  prestige_score: number;
  weekly_score: number;
  overall_rank: number;
}

interface HallOfFamePayload {
  generated_at: string;
  weekly_since: string;
  total_members: number;
  gang_role_members: number;
  spotlights: {
    overall_mvp?: HallOfFamePayload['members'][number] | null;
    longest_veteran?: HallOfFamePayload['members'][number] | null;
    combat_champion?: HallOfFamePayload['members'][number] | null;
    command_prestige?: HallOfFamePayload['members'][number] | null;
  };
  members: HallOfFameMember[];
}

function SpotlightCard({
  title,
  subtitle,
  icon,
  accentColor,
  member,
  metricLabel,
  metricValue,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  accentColor: string;
  member?: HallOfFameMember | null;
  metricLabel: string;
  metricValue: string;
}) {
  if (!member) return null;
  const status = presenceOf(member);

  return (
    <Paper p="lg" radius="md" withBorder>
      <Stack gap="sm" justify="space-between" h="100%">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Box>
            <Badge color={accentColor} variant="light" size="sm" mb={4}>
              {title}
            </Badge>
            <Text size="xs" c="dimmed">
              {subtitle}
            </Text>
          </Box>
          <ThemeIcon color={accentColor} variant="light" size={38} radius="md">
            {icon}
          </ThemeIcon>
        </Group>

        <Group gap="sm" wrap="nowrap" my={4}>
          <PresenceIndicator status={status} size={12} offset={4}>
            <Avatar
              src={member.avatar_url || null}
              size={54}
              radius="xl"
              alt={member.display_name}
            >
              PO
            </Avatar>
          </PresenceIndicator>
          <Box miw={0}>
            <Text fw={800} size="md" truncate>
              {member.display_name}
            </Text>
            <Text size="xs" c="dimmed" truncate>
              {member.game_name ? `RP: ${member.game_name}` : `@${member.username}`}
            </Text>
            <Group gap={4} mt={4} wrap="wrap">
              {member.rank ? (
                <Badge size="xs" color="orange" variant="filled">
                  {member.rank.name}
                </Badge>
              ) : member.discord_roles[0] ? (
                <Badge size="xs" color="gray" variant="light">
                  {member.discord_roles[0].name}
                </Badge>
              ) : null}
              <Badge size="xs" color={member.veteran_badge.color} variant="light">
                {member.tenure_label} in Gang
              </Badge>
            </Group>
          </Box>
        </Group>

        <Group justify="space-between" align="center" pt="xs">
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
            {metricLabel}
          </Text>
          <Badge color={accentColor} variant="outline" size="md">
            {metricValue}
          </Badge>
        </Group>
      </Stack>
    </Paper>
  );
}

function MedalBadge({ place }: { place: number }) {
  if (place === 1) {
    return (
      <Badge color="yellow" variant="filled" size="md">
        🥇 #1
      </Badge>
    );
  }
  if (place === 2) {
    return (
      <Badge color="gray" variant="filled" size="md">
        🥈 #2
      </Badge>
    );
  }
  if (place === 3) {
    return (
      <Badge color="orange" variant="filled" size="md">
        🥉 #3
      </Badge>
    );
  }
  return (
    <Badge color="dark" variant="light" size="md">
      #{place}
    </Badge>
  );
}

export function HallOfFamePage({ currentDiscordId }: { currentDiscordId?: string }) {
  const [data, setData] = useState<HallOfFamePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<LeaderboardTab>('overall');
  const [gangRolesOnly, setGangRolesOnly] = useState<boolean>(true);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: HallOfFamePayload = await api('/member/hall-of-fame');
      setData(res);
      setError('');
    } catch (e) {
      setError((e as Error).message || 'Could not load the Hall of Fame.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const myEntry = useMemo(() => {
    if (!data || !currentDiscordId) return null;
    return data.members.find(m => m.discord_id === String(currentDiscordId)) || null;
  }, [data, currentDiscordId]);

  const sortedMembers = useMemo(() => {
    if (!data) return [];
    const query = q.trim().toLowerCase();

    const filtered = data.members.filter(m => {
      if (gangRolesOnly && !m.has_gang_role) return false;
      if (!query) return true;
      const rankName = m.rank?.name || '';
      const roleNames = m.discord_roles.map(r => r.name).join(' ');
      const haystack = `${m.display_name} ${m.username} ${m.game_name || ''} ${rankName} ${roleNames}`.toLowerCase();
      return haystack.includes(query);
    });

    // Every leaderboard strictly prioritizes members with Gang Roles first (role_tier desc)
    return [...filtered].sort((a, b) => {
      if (b.role_tier !== a.role_tier) return b.role_tier - a.role_tier;

      if (tab === 'veterans') {
        if (b.days_in_gang !== a.days_in_gang) return b.days_in_gang - a.days_in_gang;
        return b.prestige_score - a.prestige_score;
      }
      if (tab === 'combat') {
        if (b.stats.combat_total !== a.stats.combat_total) return b.stats.combat_total - a.stats.combat_total;
        if (b.stats.weekly_reports !== a.stats.weekly_reports) return b.stats.weekly_reports - a.stats.weekly_reports;
        return b.prestige_score - a.prestige_score;
      }
      if (tab === 'rank') {
        const posA = a.rank?.position ?? -1;
        const posB = b.rank?.position ?? -1;
        if (posB !== posA) return posB - posA;
        if (b.stats.meetings_attended !== a.stats.meetings_attended) {
          return b.stats.meetings_attended - a.stats.meetings_attended;
        }
        return b.days_in_gang - a.days_in_gang;
      }
      // Default: 'overall'
      if (b.prestige_score !== a.prestige_score) return b.prestige_score - a.prestige_score;
      return b.days_in_gang - a.days_in_gang;
    });
  }, [data, gangRolesOnly, q, tab]);

  const podiumTop3 = useMemo(() => sortedMembers.slice(0, 3), [sortedMembers]);

  return (
    <>
      <PageHeader
        title="MVP Hall of Fame & Leaderboards"
        subtitle="Recognizing The Phoenix Order's most dedicated gang role holders, longest-serving veterans, and top turf & raid champions."
        actions={
          <Button
            variant="default"
            size="xs"
            leftSection={<LuRefreshCw size={14} />}
            loading={loading}
            onClick={load}
          >
            Refresh Standings
          </Button>
        }
      />

      <ListState
        loading={loading}
        error={error}
        empty={!data || !data.members.length}
        reload={load}
        loadingLabel="Calculating gang standings & Hall of Fame…"
        emptyTitle="No members found"
      >
        {data && (
          <Stack gap="lg">
            {/* Personal Standing Banner */}
            {myEntry && (
              <Paper p="md" radius="md" withBorder>
                <Group justify="space-between" align="center" wrap="wrap" gap="md">
                  <Group gap="md" wrap="nowrap">
                    <Avatar src={myEntry.avatar_url || null} size={48} radius="xl">
                      PO
                    </Avatar>
                    <Box>
                      <Group gap="xs">
                        <Eyebrow>Your Gang Standing</Eyebrow>
                        <Badge color="orange" variant="filled" size="sm">
                          Rank #{myEntry.overall_rank} Overall
                        </Badge>
                      </Group>
                      <Text fw={700} size="md">
                        {myEntry.display_name}{' '}
                        <Text span size="xs" c="dimmed" fw={500}>
                          ({myEntry.rank?.name || 'Member'})
                        </Text>
                      </Text>
                    </Box>
                  </Group>

                  <Group gap="lg" wrap="wrap">
                    <Box ta="center">
                      <Text size="xs" c="dimmed" tt="uppercase">
                        Time in Gang
                      </Text>
                      <Text fw={800} size="md">
                        {myEntry.days_in_gang} Days ({myEntry.tenure_label})
                      </Text>
                    </Box>
                    <Box ta="center">
                      <Text size="xs" c="dimmed" tt="uppercase">
                        Veteran Tier
                      </Text>
                      <Badge color={myEntry.veteran_badge.color} variant="light" mt={2}>
                        {myEntry.veteran_badge.label}
                      </Badge>
                    </Box>
                    <Box ta="center">
                      <Text size="xs" c="dimmed" tt="uppercase">
                        Combat &amp; Turf
                      </Text>
                      <Text fw={800} size="md">
                        {myEntry.stats.combat_total} Alerts
                      </Text>
                    </Box>
                    <Box ta="center">
                      <Text size="xs" c="dimmed" tt="uppercase">
                        Prestige Score
                      </Text>
                      <Text fw={800} size="md" c="orange.4">
                        {myEntry.prestige_score.toLocaleString()} pts
                      </Text>
                    </Box>
                  </Group>
                </Group>
              </Paper>
            )}

            {/* 4 Hall of Fame MVP Spotlight Cards */}
            <Box>
              <Group justify="space-between" align="center" mb="xs">
                <Group gap="xs">
                  <LuTrophy size={18} />
                  <Title order={4} tt="uppercase">
                    Hall of Fame Champions
                  </Title>
                </Group>
                <Badge color="orange" variant="light">
                  Prioritizing Active Gang Role Holders ({data.gang_role_members} Ranked Members)
                </Badge>
              </Group>

              <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
                <SpotlightCard
                  title="Overall Order MVP"
                  subtitle="Highest Combined Gang Prestige"
                  icon={<LuTrophy size={20} />}
                  accentColor="yellow"
                  member={data.spotlights.overall_mvp}
                  metricLabel="Prestige Score"
                  metricValue={`${(data.spotlights.overall_mvp?.prestige_score || 0).toLocaleString()} pts`}
                />
                <SpotlightCard
                  title="Longest-Serving Veteran"
                  subtitle="Most Time in The Phoenix Order"
                  icon={<LuClock size={20} />}
                  accentColor="orange"
                  member={data.spotlights.longest_veteran}
                  metricLabel="Time in Gang"
                  metricValue={`${data.spotlights.longest_veteran?.days_in_gang || 0} Days (${data.spotlights.longest_veteran?.tenure_label || '0d'})`}
                />
                <SpotlightCard
                  title="Turf & Raid Champion"
                  subtitle="Top Territory, Raid & Scanner Alerts"
                  icon={<LuSwords size={20} />}
                  accentColor="red"
                  member={data.spotlights.combat_champion}
                  metricLabel="Combat & Defense"
                  metricValue={`${data.spotlights.combat_champion?.stats.combat_total || 0} Actions (${data.spotlights.combat_champion?.stats.weekly_reports || 0} wk)`}
                />
                <SpotlightCard
                  title="Chain of Command Star"
                  subtitle="Leadership Authority & Meetings"
                  icon={<LuCrown size={20} />}
                  accentColor="teal"
                  member={data.spotlights.command_prestige}
                  metricLabel="Command Standing"
                  metricValue={
                    data.spotlights.command_prestige?.rank?.name ||
                    `${data.spotlights.command_prestige?.stats.meetings_attended || 0} Meetings`
                  }
                />
              </SimpleGrid>
            </Box>

            {/* Leaderboard Category Controls & Search */}
            <Paper p="md" radius="md" withBorder>
              <Stack gap="md">
                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                  <SegmentedControl
                    value={tab}
                    onChange={val => setTab(val as LeaderboardTab)}
                    data={[
                      { value: 'overall', label: '🏆 Overall MVP' },
                      { value: 'veterans', label: '⏳ Time in Gang' },
                      { value: 'combat', label: '⚔️ Turf & Raids' },
                      { value: 'rank', label: '🎖️ Rank & Dedication' },
                    ]}
                  />

                  <Group gap="md" wrap="wrap">
                    <Switch
                      checked={gangRolesOnly}
                      onChange={e => setGangRolesOnly(e.currentTarget.checked)}
                      label="Gang Role Holders Only"
                      size="sm"
                    />
                    <TextInput
                      placeholder="Search member or rank…"
                      leftSection={<LuSearch size={15} />}
                      value={q}
                      onChange={e => setQ(e.currentTarget.value)}
                      size="xs"
                      w={220}
                    />
                  </Group>
                </Group>

                {/* Top 3 Podium Cards for Current Tab */}
                {podiumTop3.length > 0 && !q.trim() && (
                  <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
                    {podiumTop3.map((m, idx) => {
                      const place = idx + 1;
                      const status = presenceOf(m);
                      return (
                        <Paper key={m.discord_id} p="md" radius="md" withBorder>
                          <Group justify="space-between" align="center" mb="xs">
                            <MedalBadge place={place} />
                            <Badge color={m.veteran_badge.color} variant="light" size="xs">
                              {m.veteran_badge.label}
                            </Badge>
                          </Group>
                          <Group gap="sm" wrap="nowrap">
                            <PresenceIndicator status={status} size={10} offset={4}>
                              <Avatar src={m.avatar_url || null} size={44} radius="xl">
                                PO
                              </Avatar>
                            </PresenceIndicator>
                            <Box miw={0} className="u-flex-1">
                              <Text fw={700} size="sm" truncate>
                                {m.display_name}
                              </Text>
                              <Text size="xs" c="dimmed" truncate>
                                {m.rank ? m.rank.name : m.discord_roles[0]?.name || 'Member'}
                              </Text>
                            </Box>
                            <Box ta="right">
                              {tab === 'veterans' ? (
                                <>
                                  <Text fw={800} size="sm" c="orange.4">
                                    {m.days_in_gang}d
                                  </Text>
                                  <Text size="xs" c="dimmed">
                                    {m.tenure_label}
                                  </Text>
                                </>
                              ) : tab === 'combat' ? (
                                <>
                                  <Text fw={800} size="sm" c="red.4">
                                    {m.stats.combat_total}
                                  </Text>
                                  <Text size="xs" c="dimmed">
                                    Combat
                                  </Text>
                                </>
                              ) : tab === 'rank' ? (
                                <>
                                  <Text fw={800} size="sm" c="teal.4">
                                    Pos {m.rank?.position ?? 0}
                                  </Text>
                                  <Text size="xs" c="dimmed">
                                    {m.stats.meetings_attended} mtgs
                                  </Text>
                                </>
                              ) : (
                                <>
                                  <Text fw={800} size="sm" c="yellow.4">
                                    {m.prestige_score.toLocaleString()}
                                  </Text>
                                  <Text size="xs" c="dimmed">
                                    Prestige
                                  </Text>
                                </>
                              )}
                            </Box>
                          </Group>
                        </Paper>
                      );
                    })}
                  </SimpleGrid>
                )}
              </Stack>
            </Paper>

            {/* Full Leaderboard Table */}
            {sortedMembers.length > 0 ? (
              <Paper radius="md" p={0} withBorder>
                <Table.ScrollContainer minWidth={780}>
                  <Table highlightOnHover striped>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th w={80}>Place</Table.Th>
                        <Table.Th>Member</Table.Th>
                        <Table.Th>Gang Rank &amp; Roles</Table.Th>
                        <Table.Th>Time in Gang</Table.Th>
                        <Table.Th ta="center">Turf &amp; Defense</Table.Th>
                        <Table.Th ta="center">Meetings</Table.Th>
                        <Table.Th ta="right">Prestige Score</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {sortedMembers.map((m, index) => {
                        const place = index + 1;
                        const status = presenceOf(m);
                        const isMe = currentDiscordId && m.discord_id === String(currentDiscordId);

                        return (
                          <Table.Tr key={m.discord_id}>
                            <Table.Td>
                              <MedalBadge place={place} />
                            </Table.Td>

                            <Table.Td>
                              <Group gap="sm" wrap="nowrap">
                                <PresenceIndicator status={status} size={10} offset={4}>
                                  <Avatar
                                    src={m.avatar_url || null}
                                    size={38}
                                    radius="xl"
                                    alt={m.display_name}
                                  >
                                    PO
                                  </Avatar>
                                </PresenceIndicator>
                                <Box miw={0}>
                                  <Group gap={6} wrap="nowrap">
                                    <Text size="sm" fw={700} truncate>
                                      {m.display_name}
                                    </Text>
                                    {isMe && (
                                      <Badge size="xs" color="orange" variant="filled">
                                        You
                                      </Badge>
                                    )}
                                    {m.on_loa && (
                                      <Badge size="xs" color="blue" variant="light">
                                        LOA
                                      </Badge>
                                    )}
                                  </Group>
                                  <Text size="xs" c="dimmed" truncate>
                                    @{m.username}
                                    {m.game_name ? ` · RP: ${m.game_name}` : ''}
                                  </Text>
                                </Box>
                              </Group>
                            </Table.Td>

                            <Table.Td>
                              <Group gap={6} wrap="wrap">
                                {m.rank ? (
                                  <Badge
                                    color={m.rank.staff_access ? 'yellow' : 'orange'}
                                    variant="light"
                                    leftSection={m.rank.staff_access ? <LuCrown size={11} /> : <LuShield size={11} />}
                                  >
                                    {m.rank.name}
                                  </Badge>
                                ) : m.discord_roles.length > 0 ? (
                                  m.discord_roles.slice(0, 2).map(r => (
                                    <Badge key={r.id} color="gray" variant="light" size="sm">
                                      {r.name}
                                    </Badge>
                                  ))
                                ) : (
                                  <Text size="xs" c="dimmed">
                                    No Gang Role
                                  </Text>
                                )}
                              </Group>
                            </Table.Td>

                            <Table.Td>
                              <Stack gap={2}>
                                <Group gap={6}>
                                  <Text size="sm" fw={700}>
                                    {m.days_in_gang} Days
                                  </Text>
                                  <Badge size="xs" color={m.veteran_badge.color} variant="light">
                                    {m.veteran_badge.label}
                                  </Badge>
                                </Group>
                                <Text size="xs" c="dimmed">
                                  Joined {dateShort(m.joined_at)}
                                </Text>
                              </Stack>
                            </Table.Td>

                            <Table.Td ta="center">
                              {m.stats.combat_total > 0 || m.stats.weekly_reports > 0 ? (
                                <Group gap={6} justify="center">
                                  <Badge color="red" variant="light" size="sm">
                                    {m.stats.turf} Turf
                                  </Badge>
                                  <Badge color="orange" variant="light" size="sm">
                                    {m.stats.defense} Def
                                  </Badge>
                                  {m.stats.kills > 0 && (
                                    <Badge color="gray" variant="light" size="sm">
                                      {m.stats.kills} Kills
                                    </Badge>
                                  )}
                                </Group>
                              ) : (
                                <Text size="xs" c="dimmed">
                                  —
                                </Text>
                              )}
                            </Table.Td>

                            <Table.Td ta="center">
                              {m.stats.meetings_attended > 0 ? (
                                <Badge color="teal" variant="light" size="sm" leftSection={<LuAward size={11} />}>
                                  {m.stats.meetings_attended} Attended
                                </Badge>
                              ) : (
                                <Text size="xs" c="dimmed">
                                  —
                                </Text>
                              )}
                            </Table.Td>

                            <Table.Td ta="right">
                              <Group gap={4} justify="flex-end">
                                <LuFlame size={14} color="#ff6826" />
                                <Text fw={800} size="sm">
                                  {m.prestige_score.toLocaleString()}
                                </Text>
                              </Group>
                              {m.stats.weekly_reports > 0 && (
                                <Text size="xs" c="teal.4">
                                  +{m.stats.weekly_reports} alerts this wk
                                </Text>
                              )}
                            </Table.Td>
                          </Table.Tr>
                        );
                      })}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              </Paper>
            ) : (
              <EmptyState title="No matching members">
                {gangRolesOnly
                  ? 'No members with active gang roles matched your search. Try toggling off "Gang Role Holders Only".'
                  : `No members matched "${q}".`}
              </EmptyState>
            )}
          </Stack>
        )}
      </ListState>
    </>
  );
}
