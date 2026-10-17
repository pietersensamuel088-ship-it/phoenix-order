import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Center,
  CopyButton,
  Divider,
  Drawer,
  FileInput,
  Grid,
  Group,
  Loader,
  Modal,
  Pagination,
  Paper,
  Progress,
  RingProgress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
  Textarea,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core';
import {
  LuActivity,
  LuArchive,
  LuCheck,
  LuClock,
  LuCopy,
  LuDatabase,
  LuExternalLink,
  LuEye,
  LuFileText,
  LuFileUp,
  LuFilter,
  LuGamepad2,
  LuHistory,
  LuInfo,
  LuLink,
  LuPlus,
  LuRadio,
  LuRefreshCw,
  LuSearch,
  LuShieldAlert,
  LuShieldCheck,
  LuSkull,
  LuSlidersHorizontal,
  LuStar,
  LuTrash2,
  LuTrendingUp,
  LuUpload,
  LuUser,
  LuUserCheck,
  LuUsers,
  LuX,
} from 'react-icons/lu';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';

export interface PlayerSummary {
  id: number;
  name: string;
  normalized_name: string;
  first_seen_at?: string | null;
  last_seen_at?: string | null;
  join_count: number;
  leave_count: number;
  timeout_count: number;
  kill_count: number;
  death_count: number;
  suicide_count: number;
  job_change_count: number;
  last_job?: string | null;
  last_session_status: 'online' | 'offline' | 'unknown';
  is_watchlisted: boolean;
  notes?: string | null;
  steam_id64?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayerEvent {
  id: number;
  player_id?: number | null;
  event_type: string;
  player_name: string;
  target_name?: string | null;
  weapon?: string | null;
  details: Record<string, any>;
  raw_line: string;
  fingerprint: string;
  event_timestamp: string;
  reporter_id?: number | null;
  created_at: string;
}

export interface PlayerNameHistory {
  id: number;
  player_id: number;
  old_name: string;
  new_name: string;
  change_type: string;
  confidence: string;
  raw_line: string;
  recorded_at: string;
}

export interface PlayerRelationship {
  id: number;
  player_a_id: number;
  player_a_name: string;
  player_b_id: number;
  player_b_name: string;
  other_player_id?: number;
  other_player_name?: string;
  relationship_type: string;
  status: 'proposed' | 'confirmed' | 'rejected';
  confidence_score: number;
  evidence_notes?: string | null;
  created_by_name: string;
  reviewed_by_name?: string | null;
  created_at: string;
}

export interface PlayerOverviewStats {
  total_players: number;
  total_events: number;
  active_today: number;
  name_changes_count: number;
  watchlisted_count: number;
  online_now: number;
  total_kills: number;
  total_job_changes: number;
  active_collectors: number;
}

export interface CollectorHealth {
  discord_id: number;
  username: string;
  display_name: string;
  avatar_url?: string | null;
  game_name?: string | null;
  last_state?: string | null;
  gmod_running?: boolean | null;
  app_version?: string | null;
  last_seen_at?: string | null;
  last_ingest_at?: string | null;
  is_live: boolean;
}

const formatRelativeTime = (isoString?: string | null) => {
  if (!isoString) return 'Never';
  const date = new Date(isoString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return date.toLocaleDateString();
};

export function PlayerDbPage({
  me,
  canAdmin,
  initialPlayerId,
}: {
  me?: Row;
  canAdmin: boolean;
  initialPlayerId?: string;
}) {
  const [activeTab, setActiveTab] = useState<string | null>('players');
  const [stats, setStats] = useState<PlayerOverviewStats>({
    total_players: 0,
    total_events: 0,
    active_today: 0,
    name_changes_count: 0,
    watchlisted_count: 0,
    online_now: 0,
    total_kills: 0,
    total_job_changes: 0,
    active_collectors: 0,
  });
  const [statsLoading, setStatsLoading] = useState(false);

  // Players Directory state
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [playersLoading, setPlayersLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [sortBy, setSortBy] = useState('last_seen');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [totalPlayers, setTotalPlayers] = useState(0);
  const PAGE_SIZE = 50;

  // Player Detail Drawer state
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(
    initialPlayerId ? parseInt(initialPlayerId, 10) : null
  );
  const [playerDetail, setPlayerDetail] = useState<{
    player: PlayerSummary;
    name_history: PlayerNameHistory[];
    relationships: PlayerRelationship[];
    recent_events: PlayerEvent[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [drawerTab, setDrawerTab] = useState<string | null>('events');
  const [eventFilter, setEventFilter] = useState('all');
  const [expandedEvents, setExpandedEvents] = useState<Record<number, boolean>>({});

  // Player Edit Draft
  const [draftNotes, setDraftNotes] = useState('');
  const [draftSteamId, setDraftSteamId] = useState('');
  const [draftWatchlisted, setDraftWatchlisted] = useState(false);
  const [savingPlayer, setSavingPlayer] = useState(false);

  // Global Name History state
  const [nameHistory, setNameHistory] = useState<PlayerNameHistory[]>([]);
  const [nameHistoryLoading, setNameHistoryLoading] = useState(false);
  const [nameSearch, setNameSearch] = useState('');

  // Relationships state
  const [relationships, setRelationships] = useState<PlayerRelationship[]>([]);
  const [relLoading, setRelLoading] = useState(false);
  const [proposeModalOpen, setProposeModalOpen] = useState(false);
  const [proposePlayerA, setProposePlayerA] = useState<string>('');
  const [proposePlayerB, setProposePlayerB] = useState<string>('');
  const [proposeConfidence, setProposeConfidence] = useState(70);
  const [proposeNotes, setProposeNotes] = useState('');
  const [proposing, setProposing] = useState(false);

  // Collectors state
  const [collectors, setCollectors] = useState<CollectorHealth[]>([]);
  const [collectorsLoading, setCollectorsLoading] = useState(false);

  // Import state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<any | null>(null);

  // Load Overview Stats
  const loadOverview = useCallback(async () => {
    setStatsLoading(true);
    try {
      const res = await api('/player-db/overview');
      setStats(res);
    } catch (e: any) {
      notify.error(e.message || 'Failed to load player stats');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  // Load Players Directory
  const loadPlayers = useCallback(async () => {
    setPlayersLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (watchlistOnly) params.set('watchlisted', 'true');
      params.set('sort', sortBy);
      params.set('direction', sortDir);
      params.set('page', page.toString());
      params.set('page_size', PAGE_SIZE.toString());

      const res = await api(`/player-db?${params.toString()}`);
      setPlayers(res.players || []);
      setTotalPlayers(res.total || 0);
    } catch (e: any) {
      notify.error(e.message || 'Failed to load players');
    } finally {
      setPlayersLoading(false);
    }
  }, [search, statusFilter, watchlistOnly, sortBy, sortDir, page]);

  // Load Single Player Profile
  const loadPlayerProfile = useCallback(async (id: number) => {
    setDetailLoading(true);
    try {
      const res = await api(`/player-db/${id}`);
      setPlayerDetail(res);
      setDraftNotes(res.player.notes || '');
      setDraftSteamId(res.player.steam_id64 || '');
      setDraftWatchlisted(Boolean(res.player.is_watchlisted));
    } catch (e: any) {
      notify.error(e.message || 'Failed to load player profile');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Load Global Name History
  const loadNameHistory = useCallback(async () => {
    setNameHistoryLoading(true);
    try {
      const q = nameSearch.trim() ? `?search=${encodeURIComponent(nameSearch.trim())}` : '';
      const res = await api(`/player-db/name-history${q}`);
      setNameHistory(res.history || []);
    } catch (e: any) {
      notify.error(e.message || 'Failed to load name history');
    } finally {
      setNameHistoryLoading(false);
    }
  }, [nameSearch]);

  // Load Relationships
  const loadRelationships = useCallback(async () => {
    setRelLoading(true);
    try {
      const res = await api('/player-db/relationships');
      setRelationships(res || []);
    } catch (e: any) {
      notify.error(e.message || 'Failed to load relationships');
    } finally {
      setRelLoading(false);
    }
  }, []);

  // Load Collectors
  const loadCollectors = useCallback(async () => {
    setCollectorsLoading(true);
    try {
      const res = await api('/player-db/collectors');
      setCollectors(res || []);
    } catch (e: any) {
      notify.error(e.message || 'Failed to load collector health');
    } finally {
      setCollectorsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadPlayers();
  }, [loadPlayers]);

  useEffect(() => {
    if (selectedPlayerId) {
      loadPlayerProfile(selectedPlayerId);
    }
  }, [selectedPlayerId, loadPlayerProfile]);

  useEffect(() => {
    if (activeTab === 'name_history') loadNameHistory();
    else if (activeTab === 'relationships') loadRelationships();
    else if (activeTab === 'collectors') loadCollectors();
  }, [activeTab, loadNameHistory, loadRelationships, loadCollectors]);

  // Save Player Details (notes, watchlist, steamID)
  const handleSavePlayer = async () => {
    if (!selectedPlayerId) return;
    if (draftSteamId.trim() && !/^\d{17}$/.test(draftSteamId.trim())) {
      notify.error('SteamID64 must be a 17-digit numeric string');
      return;
    }
    setSavingPlayer(true);
    try {
      const res = await api(`/player-db/${selectedPlayerId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          notes: draftNotes,
          steam_id64: draftSteamId.trim() || null,
          is_watchlisted: draftWatchlisted,
        }),
      });
      notify.success(`Updated record for ${res.name}`);
      loadPlayerProfile(selectedPlayerId);
      loadPlayers();
      loadOverview();
    } catch (e: any) {
      notify.error(e.message || 'Failed to update player');
    } finally {
      setSavingPlayer(false);
    }
  };

  // Quick Watchlist Toggle from Directory
  const handleToggleWatchlist = async (player: PlayerSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api(`/player-db/${player.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_watchlisted: !player.is_watchlisted }),
      });
      notify.info(`${player.name} ${!player.is_watchlisted ? 'added to' : 'removed from'} watchlist`);
      loadPlayers();
      loadOverview();
      if (selectedPlayerId === player.id) {
        setDraftWatchlisted(!player.is_watchlisted);
      }
    } catch (err: any) {
      notify.error(err.message || 'Failed to toggle watchlist');
    }
  };

  // Propose Alias Submission
  const handleProposeAlias = async () => {
    const aId = parseInt(proposePlayerA, 10);
    const bId = parseInt(proposePlayerB, 10);
    if (!aId || !bId) {
      notify.error('Please enter valid numeric Player IDs');
      return;
    }
    if (aId === bId) {
      notify.error('Cannot link a player to themselves');
      return;
    }
    setProposing(true);
    try {
      await api('/player-db/relationships', {
        method: 'POST',
        body: JSON.stringify({
          player_a_id: aId,
          player_b_id: bId,
          relationship_type: 'alias',
          confidence_score: proposeConfidence,
          evidence_notes: proposeNotes,
        }),
      });
      notify.success('Identity alias proposed successfully');
      setProposeModalOpen(false);
      setProposePlayerA('');
      setProposePlayerB('');
      setProposeNotes('');
      loadRelationships();
    } catch (err: any) {
      notify.error(err.message || 'Failed to propose link');
    } finally {
      setProposing(false);
    }
  };

  // Review Relationship (confirm / reject)
  const handleReviewRelationship = async (relId: number, status: 'confirmed' | 'rejected') => {
    try {
      await api(`/player-db/relationships/${relId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify.success(`Relationship ${status}`);
      loadRelationships();
      if (selectedPlayerId) loadPlayerProfile(selectedPlayerId);
    } catch (err: any) {
      notify.error(err.message || 'Failed to review relationship');
    }
  };

  // Upload Historical Log
  const handleImportLog = async () => {
    if (!importFile) return;
    setImporting(true);
    setImportResult(null);
    const form = new FormData();
    form.append('file', importFile);
    try {
      const res = await api('/player-db/import', {
        method: 'POST',
        body: form,
      });
      setImportResult(res);
      notify.success(`Log imported: ${res.events_created} events logged!`);
      loadOverview();
      loadPlayers();
    } catch (err: any) {
      notify.error(err.message || 'Failed to import console log');
    } finally {
      setImporting(false);
    }
  };

  // Filtered Events for selected player
  const filteredPlayerEvents = useMemo(() => {
    if (!playerDetail?.recent_events) return [];
    if (eventFilter === 'all') return playerDetail.recent_events;
    return playerDetail.recent_events.filter(e => e.event_type === eventFilter);
  }, [playerDetail, eventFilter]);

  return (
    <Box p="md" className="po-player-db-root">
      {/* Page Header */}
      <Paper p="lg" radius="md" mb="lg" className="po-glass-panel" withBorder>
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
          <Box>
            <Group gap="xs">
              <ThemeIcon size={34} radius="md" color="ember" variant="light">
                <LuDatabase size={20} />
              </ThemeIcon>
              <Box>
                <Title order={2} fz={{ base: 22, sm: 26 }} fw={700} c="#f4e9e2">
                  Mutiny DarkRP Player Database
                </Title>
                <Text fz="sm" c="dimmed">
                  Permanent in-game name tracking, activity logs, name change history &amp; staff investigative tools
                </Text>
              </Box>
            </Group>
          </Box>
          <Group gap="sm">
            <Button
              variant="default"
              leftSection={<LuRefreshCw size={16} />}
              loading={statsLoading}
              onClick={() => {
                loadOverview();
                loadPlayers();
              }}
            >
              Refresh
            </Button>
            <Button
              color="ember"
              leftSection={<LuFileUp size={16} />}
              onClick={() => setActiveTab('import')}
            >
              Import Console Log
            </Button>
          </Group>
        </Group>

        {/* Global Statistics Cards */}
        <SimpleGrid cols={{ base: 2, sm: 4, md: 7 }} spacing="sm" mt="lg">
          <Paper p="sm" radius="sm" withBorder>
            <Text fz="xs" c="dimmed" fw={600} tt="uppercase">
              Total Players
            </Text>
            <Text fz={22} fw={700} c="#f4e9e2">
              {stats.total_players.toLocaleString()}
            </Text>
          </Paper>

          <Paper p="sm" radius="sm" withBorder>
            <Group gap={4}>
              <LuClock size={13} color="var(--mantine-color-teal-5)" />
              <Text fz="xs" c="teal" fw={600} tt="uppercase">
                Active Today
              </Text>
            </Group>
            <Text fz={22} fw={700} c="teal">
              {stats.active_today.toLocaleString()}
            </Text>
          </Paper>

          <Paper p="sm" radius="sm" withBorder>
            <Group gap={4}>
              <LuActivity size={13} color="var(--mantine-color-green-5)" />
              <Text fz="xs" c="green" fw={600} tt="uppercase">
                Online Now
              </Text>
            </Group>
            <Text fz={22} fw={700} c="green">
              {stats.online_now.toLocaleString()}
            </Text>
          </Paper>

          <Paper p="sm" radius="sm" withBorder>
            <Group gap={4}>
              <LuFileText size={13} color="var(--mantine-color-blue-5)" />
              <Text fz="xs" c="blue" fw={600} tt="uppercase">
                Total Events
              </Text>
            </Group>
            <Text fz={22} fw={700} c="blue">
              {stats.total_events.toLocaleString()}
            </Text>
          </Paper>

          <Paper p="sm" radius="sm" withBorder>
            <Group gap={4}>
              <LuHistory size={13} color="var(--mantine-color-violet-5)" />
              <Text fz="xs" c="violet" fw={600} tt="uppercase">
                Name Changes
              </Text>
            </Group>
            <Text fz={22} fw={700} c="violet">
              {stats.name_changes_count.toLocaleString()}
            </Text>
          </Paper>

          <Paper p="sm" radius="sm" withBorder>
            <Group gap={4}>
              <LuStar size={13} color="var(--mantine-color-yellow-5)" />
              <Text fz="xs" c="yellow" fw={600} tt="uppercase">
                Watchlist
              </Text>
            </Group>
            <Text fz={22} fw={700} c="yellow">
              {stats.watchlisted_count.toLocaleString()}
            </Text>
          </Paper>

          <Paper p="sm" radius="sm" withBorder>
            <Group gap={4}>
              <LuRadio size={13} color={stats.active_collectors > 0 ? 'var(--mantine-color-teal-5)' : 'gray'} />
              <Text fz="xs" c={stats.active_collectors > 0 ? 'teal' : 'dimmed'} fw={600} tt="uppercase">
                Collectors Live
              </Text>
            </Group>
            <Text fz={22} fw={700} c={stats.active_collectors > 0 ? 'teal' : 'dimmed'}>
              {stats.active_collectors}
            </Text>
          </Paper>
        </SimpleGrid>
      </Paper>

      {/* Main Tab Navigation */}
      <Tabs value={activeTab} onChange={setActiveTab} mb="md">
        <Tabs.List>
          <Tabs.Tab value="players" leftSection={<LuUsers size={16} />}>
            Players Directory
          </Tabs.Tab>
          <Tabs.Tab value="name_history" leftSection={<LuHistory size={16} />}>
            Name History Log ({stats.name_changes_count})
          </Tabs.Tab>
          <Tabs.Tab value="relationships" leftSection={<LuLink size={16} />}>
            Identity Linking &amp; Aliases
          </Tabs.Tab>
          <Tabs.Tab value="collectors" leftSection={<LuRadio size={16} />}>
            Collector Health ({stats.active_collectors} Live)
          </Tabs.Tab>
          <Tabs.Tab value="import" leftSection={<LuUpload size={16} />}>
            Import Historical Logs
          </Tabs.Tab>
        </Tabs.List>
      </Tabs>

      {/* TAB 1: Players Directory */}
      {activeTab === 'players' && (
        <Stack gap="md">
          {/* Filters Bar */}
          <Paper p="md" radius="md" withBorder className="po-glass-panel">
            <Grid gap="sm" align="center">
              <Grid.Col span={{ base: 12, sm: 4 }}>
                <TextInput
                  placeholder="Search in-game name, SteamID64, job, notes..."
                  leftSection={<LuSearch size={16} />}
                  value={search}
                  onChange={e => {
                    setSearch(e.currentTarget.value);
                    setPage(1);
                  }}
                  rightSection={
                    search ? (
                      <ActionIcon size="sm" variant="subtle" onClick={() => setSearch('')}>
                        <LuX size={14} />
                      </ActionIcon>
                    ) : null
                  }
                />
              </Grid.Col>

              <Grid.Col span={{ base: 6, sm: 2.5 }}>
                <Select
                  placeholder="Status"
                  data={[
                    { value: 'all', label: 'All Statuses' },
                    { value: 'online', label: 'Online' },
                    { value: 'offline', label: 'Offline' },
                    { value: 'unknown', label: 'Unknown' },
                  ]}
                  value={statusFilter}
                  onChange={v => {
                    setStatusFilter(v || 'all');
                    setPage(1);
                  }}
                />
              </Grid.Col>

              <Grid.Col span={{ base: 6, sm: 2.5 }}>
                <Select
                  placeholder="Sort By"
                  data={[
                    { value: 'last_seen', label: 'Recently Seen' },
                    { value: 'first_seen', label: 'First Discovered' },
                    { value: 'kills', label: 'Most Kills' },
                    { value: 'joins', label: 'Most Joins' },
                    { value: 'name', label: 'Name (A-Z)' },
                  ]}
                  value={sortBy}
                  onChange={v => {
                    setSortBy(v || 'last_seen');
                    setPage(1);
                  }}
                />
              </Grid.Col>

              <Grid.Col span={{ base: 12, sm: 3 }}>
                <Group justify="flex-end" gap="sm">
                  <Switch
                    label="Watchlisted Only"
                    checked={watchlistOnly}
                    onChange={e => {
                      setWatchlistOnly(e.currentTarget.checked);
                      setPage(1);
                    }}
                    color="yellow"
                  />
                  {(search || statusFilter !== 'all' || watchlistOnly || sortBy !== 'last_seen') && (
                    <Button
                      variant="subtle"
                      size="xs"
                      color="gray"
                      onClick={() => {
                        setSearch('');
                        setStatusFilter('all');
                        setWatchlistOnly(false);
                        setSortBy('last_seen');
                        setPage(1);
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </Group>
              </Grid.Col>
            </Grid>
          </Paper>

          {/* Players Table / Cards */}
          {playersLoading ? (
            <Paper p="xl" ta="center" radius="md" withBorder>
              <Loader size="md" color="ember" />
              <Text size="sm" c="dimmed" mt="sm">
                Loading players directory...
              </Text>
            </Paper>
          ) : players.length === 0 ? (
            <Paper p="xl" ta="center" radius="md" withBorder>
              <ThemeIcon size={44} radius="xl" color="gray" variant="light" mx="auto" mb="sm">
                <LuUser size={22} />
              </ThemeIcon>
              <Title order={4} c="#f4e9e2">
                No players found
              </Title>
              <Text fz="sm" c="dimmed" maw={450} mx="auto" mt={4}>
                {search || statusFilter !== 'all' || watchlistOnly
                  ? 'No player records match your search filters.'
                  : 'No in-game players observed yet. Connect your tray collector or import a historical console log.'}
              </Text>
            </Paper>
          ) : (
            <Paper radius="md" withBorder style={{ overflow: 'hidden' }}>
              <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>In-Game Name</Table.Th>
                    <Table.Th>Last Job</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th>Last Seen</Table.Th>
                    <Table.Th>First Seen</Table.Th>
                    <Table.Th ta="center">Joins</Table.Th>
                    <Table.Th ta="center">K / D</Table.Th>
                    <Table.Th ta="right">Actions</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {players.map(p => {
                    const kd = p.death_count > 0 ? (p.kill_count / p.death_count).toFixed(2) : p.kill_count;
                    return (
                      <Table.Tr
                        key={p.id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setSelectedPlayerId(p.id)}
                      >
                        <Table.Td>
                          <Group gap="xs" wrap="nowrap">
                            <ActionIcon
                              size="sm"
                              variant="subtle"
                              color={p.is_watchlisted ? 'yellow' : 'gray'}
                              onClick={e => handleToggleWatchlist(p, e)}
                              title={p.is_watchlisted ? 'Watchlisted' : 'Add to watchlist'}
                            >
                              <LuStar size={15} fill={p.is_watchlisted ? 'currentColor' : 'none'} />
                            </ActionIcon>
                            <Box>
                              <Text fw={700} fz="sm" c="#f4e9e2">
                                {p.name}
                              </Text>
                              {p.steam_id64 && (
                                <Text fz="xs" c="dimmed" ff="monospace">
                                  {p.steam_id64}
                                </Text>
                              )}
                            </Box>
                          </Group>
                        </Table.Td>

                        <Table.Td>
                          {p.last_job ? (
                            <Badge color="cyan" variant="light" size="sm">
                              {p.last_job}
                            </Badge>
                          ) : (
                            <Text fz="xs" c="dimmed" fs="italic">
                              Unknown
                            </Text>
                          )}
                        </Table.Td>

                        <Table.Td>
                          <Badge
                            color={p.last_session_status === 'online' ? 'green' : p.last_session_status === 'offline' ? 'gray' : 'dark'}
                            variant="dot"
                            size="sm"
                          >
                            {p.last_session_status}
                          </Badge>
                        </Table.Td>

                        <Table.Td>
                          <Text fz="sm">{formatRelativeTime(p.last_seen_at)}</Text>
                        </Table.Td>

                        <Table.Td>
                          <Text fz="sm" c="dimmed">
                            {formatRelativeTime(p.first_seen_at)}
                          </Text>
                        </Table.Td>

                        <Table.Td ta="center">
                          <Badge variant="outline" color="gray" size="sm">
                            {p.join_count}
                          </Badge>
                        </Table.Td>

                        <Table.Td ta="center">
                          <Group gap={4} justify="center">
                            <Text fz="sm" fw={600} c="green">
                              {p.kill_count}
                            </Text>
                            <Text fz="xs" c="dimmed">
                              /
                            </Text>
                            <Text fz="sm" fw={600} c="red">
                              {p.death_count}
                            </Text>
                            <Text fz="xs" c="dimmed">
                              ({kd})
                            </Text>
                          </Group>
                        </Table.Td>

                        <Table.Td ta="right">
                          <Group gap="xs" justify="flex-end" wrap="nowrap">
                            <CopyButton value={p.name}>
                              {({ copied, copy }) => (
                                <Tooltip label={copied ? 'Copied' : 'Copy Name'}>
                                  <ActionIcon
                                    size="sm"
                                    variant="subtle"
                                    color={copied ? 'green' : 'gray'}
                                    onClick={e => {
                                      e.stopPropagation();
                                      copy();
                                    }}
                                  >
                                    <LuCopy size={14} />
                                  </ActionIcon>
                                </Tooltip>
                              )}
                            </CopyButton>
                            <Button
                              size="xs"
                              variant="light"
                              color="ember"
                              leftSection={<LuEye size={13} />}
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedPlayerId(p.id);
                              }}
                            >
                              Profile
                            </Button>
                          </Group>
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>

              {/* Pagination */}
              {totalPlayers > PAGE_SIZE && (
                <Paper p="sm" withBorder style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  <Group justify="space-between" align="center">
                    <Text fz="xs" c="dimmed">
                      Showing {(page - 1) * PAGE_SIZE + 1} -{' '}
                      {Math.min(page * PAGE_SIZE, totalPlayers)} of {totalPlayers} players
                    </Text>
                    <Pagination
                      total={Math.ceil(totalPlayers / PAGE_SIZE)}
                      value={page}
                      onChange={setPage}
                      color="ember"
                      size="sm"
                    />
                  </Group>
                </Paper>
              )}
            </Paper>
          )}
        </Stack>
      )}

      {/* TAB 2: Name History Log */}
      {activeTab === 'name_history' && (
        <Stack gap="md">
          <Paper p="md" radius="md" withBorder className="po-glass-panel">
            <Group justify="space-between" align="center" wrap="wrap" gap="sm">
              <TextInput
                placeholder="Search old name or new name..."
                leftSection={<LuSearch size={16} />}
                value={nameSearch}
                onChange={e => setNameSearch(e.currentTarget.value)}
                style={{ flex: 1, minWidth: 260 }}
              />
              <Button
                variant="default"
                size="sm"
                leftSection={<LuRefreshCw size={14} />}
                loading={nameHistoryLoading}
                onClick={loadNameHistory}
              >
                Refresh Log
              </Button>
            </Group>
          </Paper>

          {nameHistoryLoading ? (
            <Paper p="xl" ta="center" radius="md" withBorder>
              <Loader size="md" color="ember" />
            </Paper>
          ) : nameHistory.length === 0 ? (
            <Paper p="xl" ta="center" radius="md" withBorder>
              <Text fz="sm" c="dimmed">
                No RPName changes observed yet.
              </Text>
            </Paper>
          ) : (
            <Paper radius="md" withBorder style={{ overflow: 'hidden' }}>
              <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Previous In-Game Name</Table.Th>
                    <Table.Th></Table.Th>
                    <Table.Th>New In-Game Name</Table.Th>
                    <Table.Th>When Recorded</Table.Th>
                    <Table.Th>Raw Console Log Evidence</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {nameHistory.map(h => (
                    <Table.Tr key={h.id}>
                      <Table.Td>
                        <Text fw={600} fz="sm" c="red">
                          {h.old_name}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="center">
                        <Text c="dimmed">➔</Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fw={700} fz="sm" c="green">
                          {h.new_name}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="xs" c="dimmed">
                          {formatRelativeTime(h.recorded_at)}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Paper p={6} radius="xs" withBorder style={{ backgroundColor: '#110f0f' }}>
                          <Text fz="xs" ff="monospace" c="#c4bbb7">
                            {h.raw_line}
                          </Text>
                        </Paper>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Paper>
          )}
        </Stack>
      )}

      {/* TAB 3: Identity Linking & Aliases */}
      {activeTab === 'relationships' && (
        <Stack gap="md">
          <Paper p="md" radius="md" withBorder className="po-glass-panel">
            <Group justify="space-between" align="center" wrap="wrap" gap="sm">
              <Box>
                <Title order={4} c="#f4e9e2">
                  Identity Links &amp; Known Player Aliases
                </Title>
                <Text fz="xs" c="dimmed">
                  Manually verified or staff-proposed links connecting multiple observed in-game names to the same person
                </Text>
              </Box>
              <Button
                color="ember"
                leftSection={<LuPlus size={16} />}
                onClick={() => setProposeModalOpen(true)}
              >
                Propose New Link
              </Button>
            </Group>
          </Paper>

          {relLoading ? (
            <Paper p="xl" ta="center" radius="md" withBorder>
              <Loader size="md" color="ember" />
            </Paper>
          ) : relationships.length === 0 ? (
            <Paper p="xl" ta="center" radius="md" withBorder>
              <Text fz="sm" c="dimmed">
                No identity links proposed or confirmed yet.
              </Text>
            </Paper>
          ) : (
            <Paper radius="md" withBorder style={{ overflow: 'hidden' }}>
              <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Player A</Table.Th>
                    <Table.Th>Linked To (Player B)</Table.Th>
                    <Table.Th>Confidence</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th>Evidence / Notes</Table.Th>
                    <Table.Th>Proposed By</Table.Th>
                    <Table.Th ta="right">Actions</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {relationships.map(r => (
                    <Table.Tr key={r.id}>
                      <Table.Td>
                        <Text
                          fw={700}
                          fz="sm"
                          c="cyan"
                          style={{ cursor: 'pointer' }}
                          onClick={() => setSelectedPlayerId(r.player_a_id)}
                        >
                          {r.player_a_name}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text
                          fw={700}
                          fz="sm"
                          c="violet"
                          style={{ cursor: 'pointer' }}
                          onClick={() => setSelectedPlayerId(r.player_b_id)}
                        >
                          {r.player_b_name}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Badge
                          color={r.confidence_score >= 80 ? 'green' : r.confidence_score >= 50 ? 'orange' : 'gray'}
                          variant="light"
                          size="sm"
                        >
                          {r.confidence_score}%
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Badge
                          color={r.status === 'confirmed' ? 'green' : r.status === 'rejected' ? 'red' : 'orange'}
                          variant="filled"
                          size="sm"
                        >
                          {r.status}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="xs" c="dimmed" lineClamp={2}>
                          {r.evidence_notes || 'No notes provided'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="xs">{r.created_by_name}</Text>
                      </Table.Td>
                      <Table.Td ta="right">
                        <Group gap={6} justify="flex-end">
                          {r.status !== 'confirmed' && (
                            <Button
                              size="xs"
                              color="green"
                              variant="light"
                              onClick={() => handleReviewRelationship(r.id, 'confirmed')}
                            >
                              Confirm
                            </Button>
                          )}
                          {r.status !== 'rejected' && (
                            <Button
                              size="xs"
                              color="red"
                              variant="light"
                              onClick={() => handleReviewRelationship(r.id, 'rejected')}
                            >
                              Reject
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Paper>
          )}
        </Stack>
      )}

      {/* TAB 4: Collector Health */}
      {activeTab === 'collectors' && (
        <Stack gap="md">
          <Paper p="md" radius="md" withBorder className="po-glass-panel">
            <Group justify="space-between" align="center" wrap="wrap" gap="sm">
              <Box>
                <Title order={4} c="#f4e9e2">
                  Staff Tray App Ingestion Nodes
                </Title>
                <Text fz="xs" c="dimmed">
                  Health and status of staff members actively tailing Garry&apos;s Mod console logs
                </Text>
              </Box>
              <Button
                variant="default"
                size="sm"
                leftSection={<LuRefreshCw size={14} />}
                loading={collectorsLoading}
                onClick={loadCollectors}
              >
                Refresh Status
              </Button>
            </Group>
          </Paper>

          {collectorsLoading ? (
            <Paper p="xl" ta="center" radius="md" withBorder>
              <Loader size="md" color="ember" />
            </Paper>
          ) : collectors.length === 0 ? (
            <Paper p="xl" ta="center" radius="md" withBorder>
              <Text fz="sm" c="dimmed">
                No tray collectors registered yet. Members can pair their tray app under Member Panel → Game Alerts.
              </Text>
            </Paper>
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="md">
              {collectors.map(c => (
                <Card key={c.discord_id} p="md" radius="md" withBorder className="po-glass-panel">
                  <Group justify="space-between" align="flex-start" mb="xs">
                    <Box>
                      <Text fw={700} fz="sm" c="#f4e9e2">
                        {c.display_name}
                      </Text>
                      <Text fz="xs" c="dimmed">
                        @{c.username}
                      </Text>
                    </Box>
                    <Badge color={c.is_live ? 'green' : 'gray'} variant="filled" size="sm">
                      {c.is_live ? 'CONNECTED' : 'OFFLINE'}
                    </Badge>
                  </Group>

                  <Divider my="xs" opacity={0.15} />

                  <Stack gap={4}>
                    <Group justify="space-between">
                      <Text fz="xs" c="dimmed">
                        GMod Running:
                      </Text>
                      <Badge size="xs" color={c.gmod_running ? 'teal' : 'gray'} variant="light">
                        {c.gmod_running ? 'YES' : 'NO'}
                      </Badge>
                    </Group>

                    <Group justify="space-between">
                      <Text fz="xs" c="dimmed">
                        App Version:
                      </Text>
                      <Text fz="xs" ff="monospace">
                        {c.app_version || 'Unknown'}
                      </Text>
                    </Group>

                    <Group justify="space-between">
                      <Text fz="xs" c="dimmed">
                        Last Heartbeat:
                      </Text>
                      <Text fz="xs">{formatRelativeTime(c.last_seen_at)}</Text>
                    </Group>

                    <Group justify="space-between">
                      <Text fz="xs" c="dimmed">
                        Last Console Ingest:
                      </Text>
                      <Text fz="xs">{formatRelativeTime(c.last_ingest_at)}</Text>
                    </Group>
                  </Stack>
                </Card>
              ))}
            </SimpleGrid>
          )}
        </Stack>
      )}

      {/* TAB 5: Import Historical Logs */}
      {activeTab === 'import' && (
        <Stack gap="md">
          <Paper p="lg" radius="md" withBorder className="po-glass-panel">
            <Title order={4} c="#f4e9e2" mb="xs">
              Upload Historical Garry&apos;s Mod Console Log
            </Title>
            <Text fz="sm" c="dimmed" mb="md">
              Upload a past <Text span ff="monospace">console.log</Text> or text dump. The server will parse all in-game
              events, track names, record kills, jobs, RPName changes, and deduplicate against existing records.
            </Text>

            <Group align="flex-end" gap="md" wrap="wrap">
              <FileInput
                label="Select Log File (.log, .txt)"
                placeholder="Choose console.log"
                accept=".log,.txt"
                value={importFile}
                onChange={setImportFile}
                style={{ flex: 1, minWidth: 280 }}
                leftSection={<LuFileText size={16} />}
              />
              <Button
                color="ember"
                leftSection={<LuUpload size={16} />}
                disabled={!importFile}
                loading={importing}
                onClick={handleImportLog}
              >
                Upload &amp; Process Log
              </Button>
            </Group>

            {importResult && (
              <Alert icon={<LuCheck size={18} />} title="Import Completed Successfully" color="green" mt="lg">
                <SimpleGrid cols={{ base: 2, sm: 4 }} mt="xs">
                  <Box>
                    <Text fz="xs" c="dimmed">
                      Lines Processed:
                    </Text>
                    <Text fw={700} fz="sm">
                      {importResult.lines_processed} / {importResult.lines_total}
                    </Text>
                  </Box>
                  <Box>
                    <Text fz="xs" c="dimmed">
                      Events Created:
                    </Text>
                    <Text fw={700} fz="sm" c="green">
                      {importResult.events_created}
                    </Text>
                  </Box>
                  <Box>
                    <Text fz="xs" c="dimmed">
                      New Players Created:
                    </Text>
                    <Text fw={700} fz="sm" c="cyan">
                      {importResult.players_created}
                    </Text>
                  </Box>
                  <Box>
                    <Text fz="xs" c="dimmed">
                      Duplicates Skipped:
                    </Text>
                    <Text fw={700} fz="sm" c="orange">
                      {importResult.duplicates_skipped}
                    </Text>
                  </Box>
                </SimpleGrid>
              </Alert>
            )}
          </Paper>
        </Stack>
      )}

      {/* PLAYER DETAIL DRAWER */}
      <Drawer
        opened={Boolean(selectedPlayerId)}
        onClose={() => {
          setSelectedPlayerId(null);
          setPlayerDetail(null);
        }}
        position="right"
        size="lg"
        title={
          <Group gap="xs">
            <ThemeIcon size={28} radius="md" color="ember" variant="light">
              <LuUser size={16} />
            </ThemeIcon>
            <Text fw={700} fz="md" c="#f4e9e2">
              Player Dossier
            </Text>
          </Group>
        }
      >
        {detailLoading ? (
          <Box ta="center" py="xl">
            <Loader size="md" color="ember" />
            <Text fz="sm" c="dimmed" mt="xs">
              Loading player dossier...
            </Text>
          </Box>
        ) : playerDetail ? (
          <Stack gap="md">
            {/* Header Card */}
            <Paper p="md" radius="md" withBorder className="po-glass-panel">
              <Group justify="space-between" align="flex-start" wrap="nowrap">
                <Box>
                  <Group gap="xs">
                    <Title order={3} c="#f4e9e2">
                      {playerDetail.player.name}
                    </Title>
                    <CopyButton value={playerDetail.player.name}>
                      {({ copied, copy }) => (
                        <ActionIcon size="sm" variant="subtle" color={copied ? 'green' : 'gray'} onClick={copy}>
                          <LuCopy size={14} />
                        </ActionIcon>
                      )}
                    </CopyButton>
                  </Group>

                  <Group gap="xs" mt={4}>
                    {playerDetail.player.last_job && (
                      <Badge color="cyan" variant="light" size="sm">
                        {playerDetail.player.last_job}
                      </Badge>
                    )}
                    <Badge
                      color={
                        playerDetail.player.last_session_status === 'online'
                          ? 'green'
                          : playerDetail.player.last_session_status === 'offline'
                          ? 'gray'
                          : 'dark'
                      }
                      variant="filled"
                      size="sm"
                    >
                      {playerDetail.player.last_session_status}
                    </Badge>
                  </Group>
                </Box>

                <Button
                  size="xs"
                  variant={draftWatchlisted ? 'filled' : 'outline'}
                  color="yellow"
                  leftSection={<LuStar size={14} />}
                  onClick={() => setDraftWatchlisted(!draftWatchlisted)}
                >
                  {draftWatchlisted ? 'Watchlisted' : 'Add to Watchlist'}
                </Button>
              </Group>

              {/* Stats Grid */}
              <SimpleGrid cols={4} spacing="xs" mt="md">
                <Paper p="xs" radius="xs" withBorder ta="center">
                  <Text fz="xs" c="dimmed">
                    Joins
                  </Text>
                  <Text fw={700} fz="md">
                    {playerDetail.player.join_count}
                  </Text>
                </Paper>
                <Paper p="xs" radius="xs" withBorder ta="center">
                  <Text fz="xs" c="dimmed">
                    Kills
                  </Text>
                  <Text fw={700} fz="md" c="green">
                    {playerDetail.player.kill_count}
                  </Text>
                </Paper>
                <Paper p="xs" radius="xs" withBorder ta="center">
                  <Text fz="xs" c="dimmed">
                    Deaths
                  </Text>
                  <Text fw={700} fz="md" c="red">
                    {playerDetail.player.death_count}
                  </Text>
                </Paper>
                <Paper p="xs" radius="xs" withBorder ta="center">
                  <Text fz="xs" c="dimmed">
                    Job Swaps
                  </Text>
                  <Text fw={700} fz="md" c="cyan">
                    {playerDetail.player.job_change_count}
                  </Text>
                </Paper>
              </SimpleGrid>

              <Group justify="space-between" mt="xs">
                <Text fz="xs" c="dimmed">
                  First seen: {formatRelativeTime(playerDetail.player.first_seen_at)}
                </Text>
                <Text fz="xs" c="dimmed">
                  Last seen: {formatRelativeTime(playerDetail.player.last_seen_at)}
                </Text>
              </Group>
            </Paper>

            {/* Editable Staff Fields (Notes & SteamID64) */}
            <Paper p="sm" radius="md" withBorder>
              <Stack gap="xs">
                <TextInput
                  label="SteamID64 (Optional)"
                  placeholder="76561198..."
                  value={draftSteamId}
                  onChange={e => setDraftSteamId(e.currentTarget.value)}
                  size="xs"
                />
                <Textarea
                  label="Staff Investigative Notes"
                  placeholder="Record sit observations, warnings, suspicious behavior..."
                  value={draftNotes}
                  onChange={e => setDraftNotes(e.currentTarget.value)}
                  minRows={2}
                  size="xs"
                />
                <Group justify="flex-end">
                  <Button size="xs" color="ember" loading={savingPlayer} onClick={handleSavePlayer}>
                    Save Changes
                  </Button>
                </Group>
              </Stack>
            </Paper>

            {/* Drawer Sub-tabs */}
            <Tabs value={drawerTab} onChange={setDrawerTab}>
              <Tabs.List>
                <Tabs.Tab value="events" leftSection={<LuActivity size={14} />}>
                  Events ({playerDetail.recent_events.length})
                </Tabs.Tab>
                <Tabs.Tab value="name_history" leftSection={<LuHistory size={14} />}>
                  Name History ({playerDetail.name_history.length})
                </Tabs.Tab>
                <Tabs.Tab value="aliases" leftSection={<LuLink size={14} />}>
                  Aliases ({playerDetail.relationships.length})
                </Tabs.Tab>
              </Tabs.List>
            </Tabs>

            {/* Sub-tab: Events Timeline */}
            {drawerTab === 'events' && (
              <Stack gap="xs">
                <Select
                  size="xs"
                  placeholder="Filter Event Type"
                  data={[
                    { value: 'all', label: 'All Event Types' },
                    { value: 'join', label: 'Joins' },
                    { value: 'leave', label: 'Leaves' },
                    { value: 'timeout', label: 'Timeouts' },
                    { value: 'kill', label: 'Kills' },
                    { value: 'death', label: 'Deaths' },
                    { value: 'suicide', label: 'Suicides' },
                    { value: 'job_change', label: 'Job Changes' },
                    { value: 'handcuff', label: 'Handcuffs' },
                    { value: 'arrest', label: 'Arrests' },
                    { value: 'bank_robbery', label: 'Bank Robberies' },
                  ]}
                  value={eventFilter}
                  onChange={v => setEventFilter(v || 'all')}
                />

                {filteredPlayerEvents.length === 0 ? (
                  <Text fz="xs" c="dimmed" ta="center" py="md">
                    No matching events recorded.
                  </Text>
                ) : (
                  filteredPlayerEvents.map(ev => {
                    const isExpanded = Boolean(expandedEvents[ev.id]);
                    return (
                      <Paper key={ev.id} p="xs" radius="xs" withBorder style={{ backgroundColor: '#181413' }}>
                        <Group justify="space-between" align="flex-start" wrap="nowrap">
                          <Box style={{ flex: 1 }}>
                            <Group gap={6} mb={2}>
                              <Badge size="xs" color="ember" variant="light">
                                {ev.event_type}
                              </Badge>
                              <Text fz="xs" c="dimmed">
                                {formatRelativeTime(ev.event_timestamp)}
                              </Text>
                            </Group>

                            <Text fz="xs" fw={600} c="#f4e9e2">
                              {ev.event_type === 'kill' && `${ev.player_name} killed ${ev.target_name} (${ev.weapon})`}
                              {ev.event_type === 'death' && `${ev.player_name} died (${ev.weapon})`}
                              {ev.event_type === 'suicide' && `${ev.player_name} committed suicide`}
                              {ev.event_type === 'job_change' && `${ev.player_name} swapped to ${ev.details.job}`}
                              {ev.event_type === 'join' && `${ev.player_name} connected to the server`}
                              {ev.event_type === 'leave' && `${ev.player_name} disconnected`}
                              {ev.event_type === 'timeout' && `${ev.player_name} timed out`}
                              {ev.event_type === 'handcuff' && `${ev.player_name} handcuffed ${ev.target_name}`}
                              {ev.event_type === 'arrest' && `${ev.player_name} arrested by ${ev.target_name}`}
                              {ev.event_type === 'bank_robbery' && `${ev.player_name} started bank heist`}
                              {ev.event_type === 'rpname_change' && `Changed name from ${ev.details.old_name} to ${ev.details.new_name}`}
                            </Text>
                          </Box>

                          <ActionIcon
                            size="xs"
                            variant="subtle"
                            color="gray"
                            title="Toggle Raw Log"
                            onClick={() =>
                              setExpandedEvents(prev => ({
                                ...prev,
                                [ev.id]: !prev[ev.id],
                              }))
                            }
                          >
                            <LuFileText size={12} />
                          </ActionIcon>
                        </Group>

                        {/* Collapsible Raw Line Verification */}
                        {isExpanded && (
                          <Paper p={4} mt={6} radius="xs" style={{ backgroundColor: '#0c0a0a' }} withBorder>
                            <Text fz={11} ff="monospace" c="#c4bbb7" style={{ wordBreak: 'break-all' }}>
                              {ev.raw_line}
                            </Text>
                          </Paper>
                        )}
                      </Paper>
                    );
                  })
                )}
              </Stack>
            )}

            {/* Sub-tab: Name History */}
            {drawerTab === 'name_history' && (
              <Stack gap="xs">
                {playerDetail.name_history.length === 0 ? (
                  <Text fz="xs" c="dimmed" ta="center" py="md">
                    No confirmed RPName changes on record for this player.
                  </Text>
                ) : (
                  playerDetail.name_history.map(nh => (
                    <Paper key={nh.id} p="xs" radius="xs" withBorder>
                      <Group justify="space-between">
                        <Text fz="xs" c="red" fw={600}>
                          {nh.old_name}
                        </Text>
                        <Text fz="xs" c="dimmed">
                          ➔
                        </Text>
                        <Text fz="xs" c="green" fw={700}>
                          {nh.new_name}
                        </Text>
                        <Text fz="xs" c="dimmed">
                          {formatRelativeTime(nh.recorded_at)}
                        </Text>
                      </Group>
                      <Paper p={4} mt={4} radius="xs" style={{ backgroundColor: '#0c0a0a' }}>
                        <Text fz={10} ff="monospace" c="#a89f9b">
                          {nh.raw_line}
                        </Text>
                      </Paper>
                    </Paper>
                  ))
                )}
              </Stack>
            )}

            {/* Sub-tab: Linked Aliases */}
            {drawerTab === 'aliases' && (
              <Stack gap="xs">
                {playerDetail.relationships.length === 0 ? (
                  <Text fz="xs" c="dimmed" ta="center" py="md">
                    No linked aliases or alt accounts on record.
                  </Text>
                ) : (
                  playerDetail.relationships.map(rel => (
                    <Paper key={rel.id} p="xs" radius="xs" withBorder>
                      <Group justify="space-between">
                        <Box>
                          <Text
                            fz="xs"
                            fw={700}
                            c="cyan"
                            style={{ cursor: 'pointer' }}
                            onClick={() => rel.other_player_id && setSelectedPlayerId(rel.other_player_id)}
                          >
                            {rel.other_player_name}
                          </Text>
                          <Text fz={11} c="dimmed">
                            {rel.evidence_notes || 'No notes'}
                          </Text>
                        </Box>
                        <Badge
                          size="xs"
                          color={rel.status === 'confirmed' ? 'green' : 'orange'}
                          variant="filled"
                        >
                          {rel.status}
                        </Badge>
                      </Group>
                    </Paper>
                  ))
                )}
              </Stack>
            )}
          </Stack>
        ) : null}
      </Drawer>

      {/* PROPOSE ALIAS MODAL */}
      <Modal
        opened={proposeModalOpen}
        onClose={() => setProposeModalOpen(false)}
        title="Propose Player Identity Link / Alias"
      >
        <Stack gap="sm">
          <TextInput
            label="Player A ID"
            placeholder="e.g. 1"
            value={proposePlayerA}
            onChange={e => setProposePlayerA(e.currentTarget.value)}
            required
          />
          <TextInput
            label="Player B ID"
            placeholder="e.g. 2"
            value={proposePlayerB}
            onChange={e => setProposePlayerB(e.currentTarget.value)}
            required
          />
          <Select
            label="Confidence Level"
            data={[
              { value: '90', label: '90% - Confirmed In-Game Admission' },
              { value: '70', label: '70% - Strong Behavioral & Log Match' },
              { value: '50', label: '50% - Suspected Alt Account' },
            ]}
            value={proposeConfidence.toString()}
            onChange={v => setProposeConfidence(parseInt(v || '50', 10))}
          />
          <Textarea
            label="Evidence &amp; Notes"
            placeholder="Cite why these two in-game names belong to the same person..."
            value={proposeNotes}
            onChange={e => setProposeNotes(e.currentTarget.value)}
            minRows={3}
          />
          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={() => setProposeModalOpen(false)}>
              Cancel
            </Button>
            <Button color="ember" loading={proposing} onClick={handleProposeAlias}>
              Submit Proposal
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}
