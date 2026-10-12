import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActionIcon, Alert, Avatar, Badge, Box, Button, Code, CopyButton, Container,
  Group, Loader, NumberInput, Paper, Select, SimpleGrid, Stack, Table, Text, TextInput, Title,
} from '@mantine/core';
import {
  LuAward, LuCheck, LuCopy, LuFileText, LuGamepad2, LuLayers,
  LuMinus, LuPlus, LuRotateCcw, LuSparkles, LuSquare, LuTerminal, LuTrash2,
} from 'react-icons/lu';
import { api } from '../../lib/api';
import { BRAND_GRADIENT } from '../../app/theme';
import { logMutinyCommandCopy, MutinyMe } from './shared';
import { TrayStatus } from '../alerts/tray-status';
import { TrayTokenCard } from '../alerts/setup-cards';
import { canWatchFiles, pickConsoleLog, stopWatching, useAlerts } from '../alerts/store';
import '../../styles/mutiny.css';

export interface CreditTaskOption {
  key: string;
  label: string;
  credits: number | null; // null = N/A (custom input required)
  minLevel: number; // 1 = T-Mod+, 4 = Admin+
}

export const MUTINY_CREDIT_TASK_OPTIONS: CreditTaskOption[] = [
  { key: 'general_support', label: 'General Support', credits: 2, minLevel: 1 },
  { key: 'compensation_req', label: 'Compensation Request', credits: 3, minLevel: 1 },
  { key: 'player_report', label: 'Player Report', credits: 4, minLevel: 1 },
  { key: 'staff_report', label: 'Staff Report', credits: 5, minLevel: 1 },
  { key: 'warn_ban_appeal', label: 'Warn / Ban Appeal', credits: 4, minLevel: 1 },
  { key: 'staff_interview', label: 'Staff Interview', credits: 3, minLevel: 1 },
  { key: 'staff_training', label: 'Staff Training', credits: 12, minLevel: 1 },
  { key: 'interview_overview', label: 'Interview Overview (Admin+ Only)', credits: 1, minLevel: 4 },
  { key: 'training_overview', label: 'Training Overview (Admin+ Only)', credits: 5, minLevel: 4 },
  { key: 'event', label: 'Event', credits: null, minLevel: 1 },
  { key: 'admin_tasks', label: 'Admin Tasks', credits: null, minLevel: 1 },
];

export interface CreditClaimItem {
  id: string;
  task_key: string;
  task_label: string;
  credits: number;
  reference: string;
  submitting_as: string;
  steam_id64: string | null;
  created_at: string;
}

export interface SitCreditsPayload {
  in_game_sits: number;
  ticket_credits: number;
  combined_sits: number;
  sits_since: string;
  claims: CreditClaimItem[];
}

const SAVED_SIT_BIND_KEY = 'mutiny_saved_sit_bind_v1';
const SAVED_SIT_STATS_KEY = 'mutiny_saved_sit_stats_v1';
const SAVED_CREDIT_FORM_KEY = 'mutiny_saved_credit_form_v1';

function readCachedSitPayload(): SitCreditsPayload | null {
  try {
    const raw = localStorage.getItem(SAVED_SIT_STATS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.claims) ? (parsed as SitCreditsPayload) : null;
  } catch {
    return null;
  }
}

function readSavedCreditForm() {
  try {
    const raw = localStorage.getItem(SAVED_CREDIT_FORM_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function SitCreditsTab({ me }: { me: MutinyMe }) {
  const staffLevel = me.mutiny_role?.level || 1;
  const defaultSubmittingAs = me.steam?.persona_name || me.discord.display_name || 'Staff Member';
  const defaultSteamId64 = me.steam?.steam_id64 || '';
  const savedForm = useMemo(() => readSavedCreditForm(), []);

  const [data, setData] = useState<SitCreditsPayload>(() => {
    return (
      readCachedSitPayload() || {
        in_game_sits: 0,
        ticket_credits: 0,
        combined_sits: 0,
        sits_since: new Date().toISOString(),
        claims: [],
      }
    );
  });
  const [loading, setLoading] = useState<boolean>(() => !readCachedSitPayload());
  const [busy, setBusy] = useState<boolean>(false);

  // Form state (auto-saved so nothing is lost if switching tabs)
  const [selectedTaskKey, setSelectedTaskKey] = useState<string | null>(savedForm.selectedTaskKey || 'general_support');
  const [customCredits, setCustomCredits] = useState<number | string>(savedForm.customCredits ?? '');
  const [reference, setReference] = useState<string>(savedForm.reference || '');
  const [submittingAs, setSubmittingAs] = useState<string>(savedForm.submittingAs || defaultSubmittingAs);
  const [steamId64, setSteamId64] = useState<string>(savedForm.steamId64 || defaultSteamId64);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Keybind generator state
  const [sitBindKey, setSitBindKey] = useState<string>(() => {
    try {
      return localStorage.getItem(SAVED_SIT_BIND_KEY) || 'f9';
    } catch {
      return 'f9';
    }
  });
  const alertState = useAlerts();
  const browserWatching = alertState.status === 'live';

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SIT_BIND_KEY, sitBindKey);
    } catch {
      // Ignore
    }
  }, [sitBindKey]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SAVED_CREDIT_FORM_KEY,
        JSON.stringify({ selectedTaskKey, customCredits, reference, submittingAs, steamId64 })
      );
    } catch {
      // Ignore
    }
  }, [selectedTaskKey, customCredits, reference, submittingAs, steamId64]);

  const loadCredits = useCallback(async () => {
    try {
      const res: SitCreditsPayload = await api('/mutiny/sit-credits');
      setData(res);
      try {
        localStorage.setItem(SAVED_SIT_STATS_KEY, JSON.stringify(res));
      } catch {
        // Ignore
      }
    } catch {
      // Fallback if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCredits();
  }, [loadCredits]);

  // Also refresh when browser console watcher records a new sit
  useEffect(() => {
    loadCredits();
  }, [alertState.sits, loadCredits]);

  const selectedTask = useMemo(
    () => MUTINY_CREDIT_TASK_OPTIONS.find(t => t.key === selectedTaskKey) || null,
    [selectedTaskKey]
  );

  const isCustomCreditsTask = Boolean(selectedTask && selectedTask.credits === null);

  const handleAdjustInGameSit = async (delta: 1 | -1) => {
    if (busy) return;
    setBusy(true);
    try {
      await api('/member/sits/adjust', {
        method: 'POST',
        body: JSON.stringify({ delta }),
      });
      await loadCredits();
    } finally {
      setBusy(false);
    }
  };

  const handleResetAllWeekly = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api('/member/sits/reset', { method: 'POST' });
      await loadCredits();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!selectedTask) {
      setFormError('Please select which task was completed.');
      return;
    }
    if (staffLevel < selectedTask.minLevel) {
      setFormError(`${selectedTask.label} requires Admin+ clearance.`);
      return;
    }
    if (isCustomCreditsTask && (!customCredits || Number(customCredits) < 1)) {
      setFormError('Please enter how many credits were given for Event / Admin Tasks.');
      return;
    }
    if (!reference.trim()) {
      setFormError('Please enter the Ticket number, or name/Discord of member trained.');
      return;
    }

    setBusy(true);
    try {
      const res: SitCreditsPayload = await api('/mutiny/sit-credits', {
        method: 'POST',
        body: JSON.stringify({
          task_key: selectedTask.key,
          custom_credits: isCustomCreditsTask ? Number(customCredits) : null,
          reference: reference.trim(),
          submitting_as: submittingAs.trim() || defaultSubmittingAs,
          steam_id64: steamId64.trim() || defaultSteamId64 || null,
        }),
      });
      setData(res);
      const awarded = isCustomCreditsTask ? Number(customCredits) : selectedTask.credits;
      setFormSuccess(`Added +${awarded} sit credits for ${selectedTask.label} (${reference.trim()})!`);
      setReference('');
      if (isCustomCreditsTask) setCustomCredits('');
    } catch (err: any) {
      setFormError(err.message || 'Could not submit credit claim.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteClaim = async (claimId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res: SitCreditsPayload = await api(`/mutiny/sit-credits/${claimId}`, {
        method: 'DELETE',
      });
      setData(res);
    } finally {
      setBusy(false);
    }
  };

  const formattedSince = data.sits_since
    ? new Date(data.sits_since).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'This Week';

  const cleanBindKey = (sitBindKey.trim() || 'f9').replace(/"/g, '');
  const sitBindCommand = `bind ${cleanBindKey} "echo PO_SIT_TAKEN"`;

  const selectData = useMemo(
    () =>
      MUTINY_CREDIT_TASK_OPTIONS.map(opt => {
        const locked = staffLevel < opt.minLevel;
        const creditText = opt.credits === null ? 'N/A — Custom Credits' : `${opt.credits} ${opt.credits === 1 ? 'Credit' : 'Credits'}`;
        return {
          value: opt.key,
          label: `${opt.label} — ${creditText}${locked ? ' [Locked: Admin+]' : ''}`,
          disabled: locked,
        };
      }),
    [staffLevel]
  );

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        {/* Header */}
        <Group justify="space-between" align="center" wrap="wrap">
          <Box>
            <Title order={2} c="white">
              Sit Counter &amp; Task Credit Tracker
            </Title>
            <Text size="sm" c="dimmed">
              Track your in-game sits via GMod console bind, claim sit credits for completed tickets/trainings, and view your combined weekly sit total.
            </Text>
          </Box>
          <Group gap="xs">
            {loading && <Loader size="xs" color="orange" />}
            <Badge color="gray" variant="light" radius="xl" size="md">
              Counting Since: {formattedSince}
            </Badge>
            <Button
              size="xs"
              radius="xl"
              variant="subtle"
              color="gray"
              leftSection={<LuRotateCcw size={14} />}
              disabled={busy}
              onClick={handleResetAllWeekly}
            >
              Reset Weekly Counters
            </Button>
          </Group>
        </Group>

        {/* 3-Card Counter Strip: In-Game Sits + Ticket Credits = Combined Final Sit Count */}
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="lg">
          {/* 1. In-Game Sit Counter */}
          <Paper p="xl" className="sit-credits-stat-card">
            <Stack justify="space-between" h="100%" gap="sm">
              <Group justify="space-between" align="center">
                <Badge color="teal" variant="light" radius="xl" size="sm">
                  1. In-Game Sits
                </Badge>
                <LuGamepad2 size={18} color="#2dd4bf" />
              </Group>
              <Box>
                <Text className="welcome-sit-number" c="white">
                  {data.in_game_sits}
                </Text>
                <Text size="xs" c="dimmed" mt={4}>
                  From GMod <Code>PO_SIT_TAKEN</Code> bind or manual +/-
                </Text>
              </Box>
              <Group gap="xs">
                <Button
                  size="xs"
                  radius="xl"
                  color="teal"
                  variant="light"
                  leftSection={<LuPlus size={13} />}
                  disabled={busy}
                  onClick={() => handleAdjustInGameSit(1)}
                >
                  +1 Sit
                </Button>
                <Button
                  size="xs"
                  radius="xl"
                  variant="default"
                  leftSection={<LuMinus size={13} />}
                  disabled={busy || data.in_game_sits <= 0}
                  onClick={() => handleAdjustInGameSit(-1)}
                >
                  -1
                </Button>
              </Group>
            </Stack>
          </Paper>

          {/* 2. Ticket & Task Credits Counter */}
          <Paper p="xl" className="sit-credits-stat-card">
            <Stack justify="space-between" h="100%" gap="sm">
              <Group justify="space-between" align="center">
                <Badge color="orange" variant="light" radius="xl" size="sm">
                  2. Ticket &amp; Task Credits
                </Badge>
                <LuAward size={18} color="#ff912d" />
              </Group>
              <Box>
                <Text className="welcome-sit-number" c="orange.3">
                  {data.ticket_credits}
                </Text>
                <Text size="xs" c="dimmed" mt={4}>
                  Earned across <b>{data.claims.length}</b> completed {data.claims.length === 1 ? 'task' : 'tasks'} this week
                </Text>
              </Box>
              <Badge color="gray" variant="outline" radius="xl" size="sm">
                Use the Claim Form below to add credits
              </Badge>
            </Stack>
          </Paper>

          {/* 3. Combined Final Sit Count */}
          <Paper p="xl" className="sit-credits-combined-card">
            <Stack justify="space-between" h="100%" gap="sm">
              <Group justify="space-between" align="center">
                <Badge
                  size="sm"
                  radius="xl"
                  variant="gradient"
                  gradient={BRAND_GRADIENT}
                >
                  Combined Final Sit Count
                </Badge>
                <LuSparkles size={18} color="#ff6826" />
              </Group>
              <Box>
                <Text className="welcome-sit-number" c="white">
                  {data.combined_sits}
                </Text>
                <Text size="xs" c="orange.2" fw={600} mt={4}>
                  {data.in_game_sits} In-Game Sits + {data.ticket_credits} Task Credits
                </Text>
              </Box>
              <Badge color="green" variant="light" radius="xl" size="sm">
                Official Weekly Combined Total
              </Badge>
            </Stack>
          </Paper>
        </SimpleGrid>

        {/* Main 2-Column Section: Claim Credits Form + Credit Table & Tray/Console Guide */}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl" className="u-align-items-stretch">
          {/* Left Card: Claim credits for tasks completed */}
          <Paper p="xl" className="sit-credits-form-card" component="form" onSubmit={handleSubmitClaim}>
            <Stack gap="md">
              <Box>
                <Badge color="orange" variant="light" radius="xl" size="sm" mb={6}>
                  Ticket &amp; Task Credit Form
                </Badge>
                <Title order={3} c="white">
                  Claim credits for tasks completed.
                </Title>
              </Box>

              {/* Submitting As Identity Box */}
              <Paper p="md" className="sit-credits-identity-box">
                <Group gap="md" wrap="nowrap" mb="xs">
                  <Avatar
                    src={me.discord.avatar_url || null}
                    alt={submittingAs}
                    size={46}
                    radius="xl"
                    className="u-border-2px-solid-ff6826"
                  />
                  <Box className="u-flex-1">
                    <Text size="11px" c="dimmed" tt="uppercase" fw={700}>
                      Submitting as
                    </Text>
                    <Text fw={800} size="md" c="white">
                      {submittingAs || defaultSubmittingAs}
                    </Text>
                    <Text size="xs" c="orange.3" ff="monospace">
                      {steamId64 || defaultSteamId64 || 'No SteamID64 linked yet'}
                    </Text>
                  </Box>
                </Group>

                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextInput
                    size="xs"
                    label="Staff Name"
                    value={submittingAs}
                    onChange={e => setSubmittingAs(e.currentTarget.value)}
                    placeholder="e.g. TTVRecod"
                  />
                  <TextInput
                    size="xs"
                    label="SteamID64"
                    value={steamId64}
                    onChange={e => setSteamId64(e.currentTarget.value)}
                    placeholder="e.g. 76561199562667583"
                  />
                </SimpleGrid>
              </Paper>

              {/* 1. Which task was completed? * */}
              <Select
                label="Which task was completed? *"
                placeholder="Choose…"
                data={selectData}
                value={selectedTaskKey}
                onChange={setSelectedTaskKey}
                searchable
                required
                size="md"
                radius="md"
              />

              {/* Auto-credit preview or custom credit input */}
              <Box>
                <NumberInput
                  label="If Event / Admin Tasks, how many credits given?"
                  placeholder={
                    isCustomCreditsTask
                      ? 'Enter credits given (required for Event / Admin Tasks)…'
                      : selectedTask
                        ? `Auto-filled: ${selectedTask.credits} credits for ${selectedTask.label}`
                        : 'Optional unless Event / Admin Tasks'
                  }
                  value={isCustomCreditsTask ? customCredits : (selectedTask?.credits ?? '')}
                  onChange={setCustomCredits}
                  disabled={!isCustomCreditsTask}
                  min={1}
                  max={200}
                  required={isCustomCreditsTask}
                  size="md"
                  radius="md"
                />
                {selectedTask && !isCustomCreditsTask && (
                  <Text size="xs" c="teal.3" fw={600} mt={4}>
                    ✓ {selectedTask.label} automatically awards +{selectedTask.credits}{' '}
                    {selectedTask.credits === 1 ? 'sit credit' : 'sit credits'}.
                  </Text>
                )}
              </Box>

              {/* 3. Ticket number, or name/Discord of member trained * */}
              <TextInput
                label="Ticket number, or name/Discord of member trained *"
                placeholder="e.g. #ticket-4821 or TraineeName (76561198...)"
                value={reference}
                onChange={e => setReference(e.currentTarget.value)}
                required
                size="md"
                radius="md"
              />

              {formError && (
                <Alert color="red" variant="light" radius="md">
                  {formError}
                </Alert>
              )}

              {formSuccess && (
                <Alert color="teal" variant="light" radius="md">
                  {formSuccess}
                </Alert>
              )}

              <Button
                type="submit"
                size="md"
                radius="xl"
                variant="gradient"
                gradient={BRAND_GRADIENT}
                loading={busy}
                leftSection={<LuPlus size={18} />}
                fullWidth
              >
                {selectedTask
                  ? `Claim +${isCustomCreditsTask ? (customCredits || '?') : selectedTask.credits} Credits (${selectedTask.label})`
                  : 'Submit Credit Claim'}
              </Button>
            </Stack>
          </Paper>

          {/* Right Column: Official Credit Table + How Tray App Reads Console */}
          <Stack gap="lg">
            {/* Credit Values Table */}
            <Paper p="xl" className="sit-credits-form-card">
              <Group justify="space-between" align="center" mb="sm">
                <Group gap="xs">
                  <LuLayers size={16} color="#ff912d" />
                  <Text fw={700} size="md" c="white">
                    Official Task Credit Values
                  </Text>
                </Group>
                <Badge color="orange" variant="light" radius="xl" size="xs">
                  Sit Credit Chart
                </Badge>
              </Group>

              <Table striped highlightOnHover withTableBorder>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Task Completed</Table.Th>
                    <Table.Th>Clearance</Table.Th>
                    <Table.Th ta="right">Sit Credits</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {MUTINY_CREDIT_TASK_OPTIONS.map(t => (
                    <Table.Tr key={t.key}>
                      <Table.Td fw={600} c="white">
                        {t.label.replace(' (Admin+ Only)', '')}
                      </Table.Td>
                      <Table.Td>
                        <Badge
                          size="xs"
                          radius="xl"
                          color={t.minLevel >= 4 ? 'violet' : 'teal'}
                          variant="light"
                        >
                          {t.minLevel >= 4 ? 'Admin+ Only' : 'T-Mod+'}
                        </Badge>
                      </Table.Td>
                      <Table.Td ta="right" fw={800} ff="monospace" c={t.credits ? 'orange.3' : 'dimmed'}>
                        {t.credits !== null ? `+${t.credits}` : 'N/A (Custom)'}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Paper>

            {/* How to Connect Tray App / GMod Console Log */}
            <Paper p="xl" className="sit-credits-form-card">
              <Stack gap="sm">
                <Group justify="space-between" align="center" wrap="wrap">
                  <Group gap="xs">
                    <LuTerminal size={16} color="#2dd4bf" />
                    <Text fw={700} size="md" c="white">
                      How the Tray App Reads Your In-Game Sit Keybind
                    </Text>
                  </Group>
                  <TrayStatus />
                </Group>

                <Text size="xs" c="dimmed">
                  Every time you press your sit keybind in Garry&apos;s Mod, it prints <Code>PO_SIT_TAKEN</Code> into your local console. Here is the 3-step setup so the Tray App (or Browser) counts it automatically:
                </Text>

                <Box p="sm" className="sit-credits-step-box">
                  <Text size="xs" fw={700} c="orange.3">
                    Step 1 — Enable <Code>-condebug</Code> in Steam
                  </Text>
                  <Text size="xs" c="dimmed" mt={2}>
                    In Steam, right-click <b>Garry&apos;s Mod → Properties → Launch Options</b> and add <Code>-condebug</Code>. This makes GMod save console lines live to <Code>garrysmod\console.log</Code>.
                  </Text>
                </Box>

                <Box p="sm" className="sit-credits-step-box">
                  <Text size="xs" fw={700} c="orange.3" mb={6}>
                    Step 2 — Bind <Code>echo PO_SIT_TAKEN</Code> in GMod Console (F10)
                  </Text>
                  <Group gap="xs" wrap="nowrap">
                    <TextInput
                      size="xs"
                      w={64}
                      value={sitBindKey}
                      onChange={e => setSitBindKey(e.currentTarget.value)}
                      aria-label="Sit bind key"
                    />
                    <TextInput
                      size="xs"
                      readOnly
                      className="u-flex-1"
                      value={sitBindCommand}
                    />
                    <CopyButton value={sitBindCommand} timeout={1500}>
                      {({ copied, copy }) => (
                        <Button
                          size="xs"
                          radius="xl"
                          color={copied ? 'teal' : 'orange'}
                          variant={copied ? 'filled' : 'light'}
                          leftSection={copied ? <LuCheck size={13} /> : <LuCopy size={13} />}
                          onClick={() => {
                            copy();
                            logMutinyCommandCopy(sitBindCommand, 'Sit Counter Console Bind', {
                              page: '/mutiny/sits',
                            });
                          }}
                        >
                          {copied ? 'Copied' : 'Copy'}
                        </Button>
                      )}
                    </CopyButton>
                  </Group>
                </Box>

                <Box p="sm" className="sit-credits-step-box">
                  <Text size="xs" fw={700} c="teal.3" mb={6}>
                    Step 3 — Pair the Windows Tray App (or Watch <Code>console.log</Code> in Browser)
                  </Text>
                  <TrayTokenCard />
                  <Group gap="xs" mt="sm" pt="xs" className="u-border-top-1px-solid-rgba-255-255-255-0-08">
                    <Button
                      size="xs"
                      radius="xl"
                      variant="light"
                      color="teal"
                      leftSection={<LuFileText size={14} />}
                      disabled={!canWatchFiles()}
                      onClick={pickConsoleLog}
                    >
                      {browserWatching ? 'Watching console.log in Browser' : 'Or Watch console.log in Browser'}
                    </Button>
                    {browserWatching && (
                      <Button
                        size="xs"
                        radius="xl"
                        variant="default"
                        leftSection={<LuSquare size={12} />}
                        onClick={() => stopWatching()}
                      >
                        Stop Browser Watcher
                      </Button>
                    )}
                  </Group>
                </Box>
              </Stack>
            </Paper>
          </Stack>
        </SimpleGrid>

        {/* Bottom Log: Claimed Ticket & Task Credits This Week */}
        <Paper p="xl" className="sit-credits-form-card">
          <Group justify="space-between" align="center" mb="md">
            <Box>
              <Text fw={700} size="md" c="white">
                This Week&apos;s Claimed Task &amp; Ticket Credits ({data.claims.length})
              </Text>
              <Text size="xs" c="dimmed">
                Every ticket, report, appeal, interview, or training you log here is added directly to your Combined Final Sit Count.
              </Text>
            </Box>
            <Badge color="orange" variant="filled" radius="xl" size="md">
              +{data.ticket_credits} Total Task Credits
            </Badge>
          </Group>

          {data.claims.length === 0 ? (
            <Text size="sm" c="dimmed" py="md" ta="center">
              No ticket or task credits claimed yet this week. Use the form above after completing a ticket or training!
            </Text>
          ) : (
            <Table striped highlightOnHover withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Task Completed</Table.Th>
                  <Table.Th>Ticket # / Member Trained</Table.Th>
                  <Table.Th>Submitted As</Table.Th>
                  <Table.Th>When</Table.Th>
                  <Table.Th ta="right">Credits</Table.Th>
                  <Table.Th w={50} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.claims.map(claim => (
                  <Table.Tr key={claim.id}>
                    <Table.Td fw={700} c="white">
                      {claim.task_label}
                    </Table.Td>
                    <Table.Td ff="monospace" c="orange.2">
                      {claim.reference}
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" fw={600} c="white">
                        {claim.submitting_as}
                      </Text>
                      {claim.steam_id64 && (
                        <Text size="10px" c="dimmed" ff="monospace">
                          {claim.steam_id64}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed">
                        {new Date(claim.created_at).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">
                      <Badge color="orange" variant="light" radius="xl">
                        +{claim.credits}
                      </Badge>
                    </Table.Td>
                    <Table.Td ta="right">
                      <ActionIcon
                        size="sm"
                        color="red"
                        variant="subtle"
                        disabled={busy}
                        onClick={() => handleDeleteClaim(claim.id)}
                        aria-label="Delete claim"
                      >
                        <LuTrash2 size={14} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Paper>
      </Stack>
    </Container>
  );
}
