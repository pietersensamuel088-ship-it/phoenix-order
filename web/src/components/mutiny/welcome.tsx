import React, { useCallback, useEffect, useState } from 'react';
import {
  Avatar, Badge, Box, Button, CopyButton, Container, Group, Loader, Paper, SimpleGrid, Stack, Text, TextInput, ThemeIcon, Title,
} from '@mantine/core';
import {
  LuAward, LuBot, LuBuilding2, LuCalculator, LuCheck, LuChevronRight, LuClipboardCheck, LuCopy, LuDatabase, LuGamepad2,
  LuMinus, LuPlus, LuRotateCcw, LuScrollText, LuShieldCheck, LuTerminal,
} from 'react-icons/lu';
import { api } from '../../lib/api';
import { logMutinyCommandCopy, MutinyMe } from './shared';
import { SitCreditsPayload } from './sit-credits';
import { BRAND_GRADIENT } from '../../app/theme';
import '../../styles/mutiny.css';

const QUICK_STAFF_BINDS = [
  { label: '!blogs', cmd: 'bind b "say !blogs"' },
  { label: '!menu', cmd: 'bind m "say !menu"' },
  { label: '!warns', cmd: 'bind n "say !warns"' },
  { label: '!jblacklist', cmd: 'bind j "say !jblacklist"' },
];

const SAVED_SIT_BIND_KEY = 'mutiny_saved_sit_bind_v1';
const SAVED_SIT_STATS_KEY = 'mutiny_saved_sit_stats_v1';

function readCachedSitStats(): Partial<SitCreditsPayload> {
  try {
    const raw = localStorage.getItem(SAVED_SIT_STATS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function WelcomeTab({ me, onNavigate }: { me: MutinyMe; onNavigate: (slug: string) => void }) {
  const steamConnected = Boolean(me.steam?.steam_id64);
  const cachedStats = readCachedSitStats();

  const [sits, setSits] = useState<number>(cachedStats.in_game_sits ?? 0);
  const [ticketCredits, setTicketCredits] = useState<number>(cachedStats.ticket_credits ?? 0);
  const [combinedSits, setCombinedSits] = useState<number>(cachedStats.combined_sits ?? 0);
  const [sitsSince, setSitsSince] = useState<string | null>(cachedStats.sits_since ?? null);
  const [sitsLoading, setSitsLoading] = useState<boolean>(cachedStats.combined_sits === undefined);
  const [sitsBusy, setSitsBusy] = useState<boolean>(false);
  const [sitBindKey, setSitBindKey] = useState<string>(() => {
    try {
      return localStorage.getItem(SAVED_SIT_BIND_KEY) || 'f9';
    } catch {
      return 'f9';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SIT_BIND_KEY, sitBindKey);
    } catch {
      // Ignore
    }
  }, [sitBindKey]);

  const loadGameStats = useCallback(async () => {
    try {
      const res: SitCreditsPayload = await api('/mutiny/sit-credits');
      setSits(res.in_game_sits);
      setTicketCredits(res.ticket_credits);
      setCombinedSits(res.combined_sits);
      setSitsSince(res.sits_since || null);
      try {
        localStorage.setItem(SAVED_SIT_STATS_KEY, JSON.stringify(res));
      } catch {
        // Ignore
      }
    } catch {
      // Ignore if not available in offline dev preview
    } finally {
      setSitsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGameStats();
  }, [loadGameStats]);

  const handleAdjustSit = async (delta: 1 | -1) => {
    if (sitsBusy) return;
    setSitsBusy(true);
    try {
      await api('/member/sits/adjust', {
        method: 'POST',
        body: JSON.stringify({ delta }),
      });
      await loadGameStats();
    } finally {
      setSitsBusy(false);
    }
  };

  const handleResetSits = async () => {
    if (sitsBusy) return;
    setSitsBusy(true);
    try {
      await api('/member/sits/reset', { method: 'POST' });
      await loadGameStats();
    } finally {
      setSitsBusy(false);
    }
  };

  const formattedSince = sitsSince
    ? new Date(sitsSince).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'This Week';

  const cleanBindKey = (sitBindKey.trim() || 'f9').replace(/"/g, '');
  const sitBindCommand = `bind ${cleanBindKey} "echo PO_SIT_TAKEN"`;

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        {/* Clean Rounded Greeting Card */}
        <Paper
          p={{ base: 'lg', sm: 'xl' }}
          className="welcome-1"
        >
          <Group justify="space-between" align="center" wrap="wrap" gap="md">
            <Group gap="md">
              <Avatar
                src={me.discord.avatar_url || null}
                alt={me.discord.display_name}
                size={68}
                radius="xl"
                className="u-border-2px-solid-ff6826"
              />
              <Box>
                <Badge color="green" variant="light" size="sm" radius="xl" mb={6}>
                  Mutiny Staff
                </Badge>
                <Title order={2} c="white">
                  Welcome, {me.discord.display_name}
                </Title>
                <Text size="sm" c="dimmed">
                  {me.rank?.name || 'Staff Member'}
                </Text>
              </Box>
            </Group>

            <Group gap="xs">
              <Button
                variant="default"
                radius="xl"
                size="md"
                leftSection={<LuAward size={18} />}
                onClick={() => onNavigate('sits')}
              >
                Sits &amp; Credits
              </Button>
              <Button
                variant="gradient"
                gradient={BRAND_GRADIENT}
                radius="xl"
                size="md"
                leftSection={<LuCalculator size={18} />}
                onClick={() => onNavigate('calculator')}
              >
                Open Punishment Calculator
              </Button>
            </Group>
          </Group>
        </Paper>

        {/* Personal Weekly Sit Counter & Quick Keybind Tracker (T-Mod+) */}
        <Paper p={{ base: 'lg', sm: 'xl' }} className="welcome-sit-card">
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
            {/* Left: Personal Sit Counter + Ticket Credits + Combined Total */}
            <Stack justify="space-between" gap="md">
              <Box>
                <Group justify="space-between" align="center" mb={10}>
                  <Group gap="xs">
                    <Badge color="orange" variant="filled" size="sm" radius="xl">
                      Weekly Sit &amp; Credit Tracker
                    </Badge>
                    <Badge color="gray" variant="light" size="xs" radius="xl">
                      Since {formattedSince}
                    </Badge>
                  </Group>
                  {sitsLoading && <Loader size="xs" color="orange" />}
                </Group>

                <SimpleGrid cols={3} spacing="sm" my="xs">
                  <Box p="sm" className="welcome-sit-mini-stat">
                    <Text size="11px" c="dimmed" fw={700} tt="uppercase">
                      In-Game Sits
                    </Text>
                    <Text fw={900} size="xl" c="white">
                      {sits}
                    </Text>
                  </Box>
                  <Box p="sm" className="welcome-sit-mini-stat">
                    <Text size="11px" c="dimmed" fw={700} tt="uppercase">
                      Ticket Credits
                    </Text>
                    <Text fw={900} size="xl" c="orange.3">
                      +{ticketCredits}
                    </Text>
                  </Box>
                  <Box p="sm" className="welcome-sit-mini-combined">
                    <Text size="11px" c="orange.2" fw={800} tt="uppercase">
                      Final Sit Count
                    </Text>
                    <Text fw={900} size="xl" c="white">
                      {combinedSits}
                    </Text>
                  </Box>
                </SimpleGrid>
              </Box>

              <Group gap="xs" wrap="wrap">
                <Button
                  size="sm"
                  radius="xl"
                  variant="gradient"
                  gradient={BRAND_GRADIENT}
                  leftSection={<LuPlus size={15} />}
                  loading={sitsBusy}
                  onClick={() => handleAdjustSit(1)}
                >
                  +1 Sit
                </Button>
                <Button
                  size="sm"
                  radius="xl"
                  variant="default"
                  leftSection={<LuMinus size={15} />}
                  disabled={sits <= 0 || sitsBusy}
                  onClick={() => handleAdjustSit(-1)}
                >
                  -1
                </Button>
                <Button
                  size="sm"
                  radius="xl"
                  color="orange"
                  variant="light"
                  leftSection={<LuAward size={15} />}
                  onClick={() => onNavigate('sits')}
                >
                  Claim Ticket Credits
                </Button>
                <Button
                  size="sm"
                  radius="xl"
                  variant="subtle"
                  color="gray"
                  leftSection={<LuRotateCcw size={14} />}
                  disabled={sitsBusy}
                  onClick={handleResetSits}
                >
                  Reset
                </Button>
              </Group>
            </Stack>

            {/* Right: In-Game Sit Keybind & Essential Staff Binds */}
            <Box p="md" className="welcome-sit-bind-box">
              <Stack gap="sm">
                <Group justify="space-between" align="center">
                  <Group gap="xs">
                    <LuTerminal size={15} color="#ff912d" />
                    <Text fw={700} size="sm" c="white">
                      GMod Sit Keybind &amp; Quick Staff Binds
                    </Text>
                  </Group>
                  <Badge color="teal" variant="light" size="xs" radius="xl">
                    F10 Console
                  </Badge>
                </Group>

                <Text size="xs" c="dimmed">
                  Paste this bind in your Garry&apos;s Mod console (<Text span ff="monospace" c="orange.3">F10</Text>) to log sits with 1 key press:
                </Text>

                <Group gap="xs" wrap="nowrap">
                  <TextInput
                    size="xs"
                    w={68}
                    value={sitBindKey}
                    onChange={e => setSitBindKey(e.currentTarget.value)}
                    placeholder="Key"
                    aria-label="Bind key"
                    styles={{
                      input: {
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        textAlign: 'center',
                        background: 'rgba(255, 255, 255, 0.04)',
                        color: '#ff912d',
                        borderRadius: 8,
                      },
                    }}
                  />
                  <TextInput
                    readOnly
                    size="xs"
                    className="u-flex-1"
                    value={sitBindCommand}
                    styles={{
                      input: {
                        fontFamily: 'monospace',
                        fontWeight: 600,
                        background: 'rgba(0, 0, 0, 0.35)',
                        color: '#fff',
                        borderRadius: 8,
                      },
                    }}
                  />
                  <CopyButton value={sitBindCommand} timeout={1600}>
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
                            page: '/mutiny/welcome',
                          });
                        }}
                      >
                        {copied ? 'Copied' : 'Copy Bind'}
                      </Button>
                    )}
                  </CopyButton>
                </Group>

                <Group gap={6} wrap="wrap" pt={2}>
                  <Text size="11px" c="dimmed" fw={600}>
                    Core Binds:
                  </Text>
                  {QUICK_STAFF_BINDS.map(b => (
                    <CopyButton key={b.label} value={b.cmd} timeout={1500}>
                      {({ copied, copy }) => (
                        <Button
                          size="compact-xs"
                          radius="xl"
                          variant={copied ? 'filled' : 'default'}
                          color={copied ? 'teal' : 'gray'}
                          leftSection={copied ? <LuCheck size={11} /> : <LuCopy size={11} />}
                          onClick={() => {
                            copy();
                            logMutinyCommandCopy(b.cmd, `Core Staff Bind (${b.label})`, {
                              page: '/mutiny/welcome',
                            });
                          }}
                        >
                          {copied ? `Copied ${b.label}` : b.cmd}
                        </Button>
                      )}
                    </CopyButton>
                  ))}
                </Group>
              </Stack>
            </Box>
          </SimpleGrid>
        </Paper>

        {/* Action Cards */}
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="lg">
          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color="ember" variant="light" size={46} radius="lg" mb="md">
                <LuCalculator size={22} />
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                Punishment Calculator
              </Text>
              <Text size="sm" c="dimmed">
                Get the exact punishment, stack RDM/ARDM/RDA, combine multi-rule sits, convert LTAPs to jails, and autocomplete in-game player names.
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="gradient"
              gradient={BRAND_GRADIENT}
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('calculator')}
              fullWidth
            >
              Open Calculator
            </Button>
          </Paper>

          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color="blue" variant="light" size={46} radius="lg" mb="md">
                <LuDatabase size={22} />
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                Player Database
              </Text>
              <Text size="sm" c="dimmed">
                Permanent in-game name tracking, RPName change timeline, combat & robbery events, watchlist toggles, and live tray collector streams.
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="default"
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('player-db')}
              fullWidth
            >
              Search Players
            </Button>
          </Paper>

          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color="green" variant="light" size={46} radius="lg" mb="md">
                <LuClipboardCheck size={22} />
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                Base Checklists
              </Text>
              <Text size="sm" c="dimmed">
                Track base and megabase compliance against official server rules with daily 7:00 AM restart cycles and recheck histories.
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="default"
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('base-checklists')}
              fullWidth
            >
              Open Checklists
            </Button>
          </Paper>

          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color="ember" variant="light" size={46} radius="lg" mb="md">
                <LuBuilding2 size={22} />
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                Gang Megabase Templates
              </Text>
              <Text size="sm" c="dimmed">
                Saved gang base catalogs, up to 12 pictures max, 1-click clipboard image copy, and zip exporter for fast Mutiny logging across restarts.
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="default"
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('megabase-templates')}
              fullWidth
            >
              Open Gang Templates
            </Button>
          </Paper>

          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color="teal" variant="light" size={46} radius="lg" mb="md">
                <LuBot size={22} />
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                Staff AI Assistant
              </Text>
              <Text size="sm" c="dimmed">
                Instant answers on Mutiny DarkRP server rules, fading door spacing, raid dispute handling, and warn formats.
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="default"
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('staff-ai')}
              fullWidth
            >
              Open Staff AI
            </Button>
          </Paper>

          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color="orange" variant="light" size={46} radius="lg" mb="md">
                <LuScrollText size={22} />
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                Server Rules
              </Text>
              <Text size="sm" c="dimmed">
                Search all 8 sections of the official Mutiny Server Rules and copy rule citations in one click.
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="default"
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('rules')}
              fullWidth
            >
              View Rules
            </Button>
          </Paper>

          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color={steamConnected ? 'teal' : 'yellow'} variant="light" size={46} radius="lg" mb="md">
                {steamConnected ? <LuShieldCheck size={22} /> : <LuGamepad2 size={22} />}
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                My Details
              </Text>
              <Text size="sm" c="dimmed">
                {steamConnected
                  ? `Steam linked (${me.steam?.persona_name || me.steam?.steam_id64}). View your Discord & Steam profile.`
                  : 'Connect your Steam account and inspect your verified Discord staff details.'}
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="default"
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('details')}
              fullWidth
            >
              My Profile
            </Button>
          </Paper>
        </SimpleGrid>
      </Stack>
    </Container>
  );
}
