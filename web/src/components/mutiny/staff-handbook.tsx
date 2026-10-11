import React, { useMemo, useState } from 'react';
import {
  Badge, Box, Button, Code, Container, CopyButton, Group, Paper,
  ScrollArea, SimpleGrid, Stack, Table, Text, TextInput, Title,
} from '@mantine/core';
import {
  LuBookOpen, LuCheck, LuCopy, LuGavel, LuKeyboard, LuLayers,
  LuSearch, LuShieldAlert, LuShieldCheck, LuTerminal,
} from 'react-icons/lu';
import {
  PUNISHMENT_RULES,
  TRIAL_MODERATOR_COMMANDS,
} from './data/punishment-data';

type HandbookSubTab = 'punishment-table' | 'commands-sits' | 'failbase-guide';

const QUICK_TIME_EXPRESSIONS = [
  { expr: '1m', meaning: '1 minute' },
  { expr: '1h', meaning: '1 hour' },
  { expr: '1d', meaning: '1 day' },
  { expr: '1w', meaning: '1 week' },
  { expr: '1mo', meaning: '1 month' },
];

const WHITELISTED_BUILD_AREAS = [
  { title: '1. Large Spawn Tunnel Side Room', note: 'Only the side room inside the large spawn tunnel.' },
  { title: '2. Sewers Under Fountain', note: 'Whitelisted underground sewer area.' },
  { title: '3. Beach Warehouse & Pier', note: 'Open warehouse and pier area by the beach.' },
  { title: '4. Big Rooftop near PD', note: 'Accessible rooftop zone near Police Department.' },
  { title: '5. Parking Lot / Garage Roof', note: 'Top level of the parking garage.' },
];

const ESSENTIAL_BINDS = [
  {
    name: 'Open !bLogs Menu',
    command: 'bind p "say !blogs"',
    tip: 'Press X -> Always -> Yes while bLogs is open so you can talk in voice chat during sits!',
  },
  {
    name: 'Open Admin !menu',
    command: 'bind m "say !menu"',
    tip: 'Quickly open the SAM admin menu for teleporting, jailing, or rank tools.',
  },
  {
    name: 'Open !warns Menu',
    command: 'bind l "say !warns"',
    tip: 'Go to Settings -> Enable Table-View & Dark-Mode. Never press the wiping X!',
  },
  {
    name: 'Open !jblacklist Menu',
    command: 'bind k "say !jblacklist"',
    tip: 'Used for weapon blacklists (Dmgban/Blacklist) and job blacklists.',
  },
];

const CHAT_TARGETING_RULES = [
  {
    symbol: '^',
    meaning: 'Target Yourself',
    example: '!mute ^ 1 Test',
    detail: 'Targets yourself in any chat command.',
    color: 'teal',
  },
  {
    symbol: '@',
    meaning: 'Target Player in Crosshair',
    example: '!bring @',
    detail: 'Targets the player you are currently looking directly at.',
    color: 'blue',
  },
  {
    symbol: '"Name"',
    meaning: 'Names with Spaces',
    example: '!goto "John Doe"',
    detail: 'Always wrap player names containing spaces inside quotation marks.',
    color: 'orange',
  },
  {
    symbol: 'SteamID',
    meaning: 'Unambiguous ID Target',
    example: '!jailid STEAM_0:1:12345 60 RDM',
    detail: 'Preferred when players have similar names or special characters.',
    color: 'cyan',
  },
  {
    symbol: '*',
    meaning: 'All Players (DANGER)',
    example: 'NEVER use on !jail / !freeze',
    detail: 'Targets every player on the server. Never use * on moderation commands!',
    color: 'red',
  },
];

const FAILBASE_CATEGORIES = [
  {
    title: '1. Door & Keypad Rules',
    badge: 'Check with Admin Keypad Tool',
    color: 'orange',
    rules: [
      { label: '5-Second Hold Minimum', detail: 'Every fading door must stay open for at least 5 full seconds when triggered.' },
      { label: 'Keypad Height & Visibility', detail: 'Keypads must be clearly visible at normal eye/chest level — never hidden or placed too low on the floor.' },
      { label: 'Visible Normal Doors', detail: 'Fading doors cannot be invisible and cannot be a tiny prop used as a fake door.' },
      { label: 'Max Fading Doors', detail: 'Maximum 3 fading doors per base (up to 4 only for an approved 6+ player Megabase).' },
    ],
  },
  {
    title: '2. Entrance & Movement Rules',
    badge: 'Must Walk In On Foot',
    color: 'teal',
    rules: [
      { label: 'No Crouch or Jump Entrances', detail: 'Raiders must be able to walk through the entire entrance normally on foot without crouching or jumping.' },
      { label: 'No Zig-Zags or 1-Player Mazes', detail: 'Entrances cannot force players through tight 1-player-wide zig-zags or funneling ramps.' },
      { label: 'No Blackout / Disorientating Materials', detail: 'Bases cannot be pitch-black (Blackout) or use flashing/reflective textures that hide ramps or players.' },
      { label: 'No No-Collided Entrance Props', detail: 'No-collided props are strictly forbidden in defensive entrances/base defences and can never be invisible.' },
    ],
  },
  {
    title: '3. Peek & Shooting Rules',
    badge: 'Fair Line of Sight',
    color: 'red',
    rules: [
      { label: 'No Head-Glitch or No-Collide Peeks', detail: 'Defenders cannot shoot over/through props where only the tip of their head is exposed or via no-collided props.' },
      { label: 'No One-Way Top-Down Peeks', detail: 'Peeks must allow raiders a fair two-way line of sight — no steep top-down one-way angles.' },
      { label: 'No Crouch Peeks with Excessive Buttons', detail: 'Defenders cannot use crouch-only peeks or spam multiple buttons to control shooter windows.' },
      { label: 'No Funneling Ramps at Zig-Zag Ends', detail: 'Forcing raiders up an angled ramp at the end of a narrow corridor into gunfire is a fail-base.' },
    ],
  },
  {
    title: '4. Outside, KOS Signs & Raid Timers',
    badge: 'Raid & Sign Checks',
    color: 'blue',
    rules: [
      { label: 'Valid KOS Sign Wording', detail: 'KOS signs may only enforce KOS for raid actions (lockpicking/keypad cracking), entering past the sign, or lingering after warnings — never "KOS near base".' },
      { label: 'Uncovered Cameras', detail: 'Security cameras cannot be hidden inside props or covered up.' },
      { label: 'Raid Cooldowns & Mayor Immunity', detail: '20m cooldown before raiding the same player again. Max 15m raid duration. New Mayor has 5m immunity during a PD raid and cannot fight raiders.' },
      { label: 'Legal Megabase Requirements', detail: 'Requires BOTH: (1) at least 6 players in the same party when created, AND (2) approval from a Moderator+.' },
    ],
  },
];

export function StaffHandbookTab() {
  const [subTab, setSubTab] = useState<HandbookSubTab>('punishment-table');
  const [tableSearch, setTableSearch] = useState('');
  const [cmdSearch, setCmdSearch] = useState('');

  const filteredPunishments = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return PUNISHMENT_RULES;
    return PUNISHMENT_RULES.filter(
      r =>
        r.name.toLowerCase().includes(q) ||
        r.shortName.toLowerCase().includes(q) ||
        (r.subtitle && r.subtitle.toLowerCase().includes(q)) ||
        r.category.toLowerCase().includes(q),
    );
  }, [tableSearch]);

  const filteredCommands = useMemo(() => {
    const q = cmdSearch.trim().toLowerCase();
    if (!q) return TRIAL_MODERATOR_COMMANDS;
    return TRIAL_MODERATOR_COMMANDS.filter(
      c =>
        c.command.toLowerCase().includes(q) ||
        c.syntax.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q),
    );
  }, [cmdSearch]);

  return (
    <Container size="xl" py="lg">
      <Stack gap="xl">
        {/* Top Header + Clean 3-Pill Switcher */}
        <Group justify="space-between" align="flex-end" wrap="wrap" gap="md">
          <Box>
            <Group gap="xs" mb={4}>
              <Badge color="orange" variant="light" radius="xl" leftSection={<LuBookOpen size={12} />}>
                Staff Reference Hub
              </Badge>
              <Badge color="teal" variant="light" radius="xl">
                Rule 1.7: Leniency First
              </Badge>
            </Group>
            <Title order={2} fw={800} c="white">
              Staff Handbook, Punishment Table &amp; Fail-Base Guide
            </Title>
            <Text size="sm" c="dimmed">
              Everything you need during a sit: full 18-offence punishment matrix, chat targeting &amp; keybinds, and fail-base inspection rules.
            </Text>
          </Box>

          <Group
            gap={6}
            p={5}
            style={{
              borderRadius: 999,
              background: 'rgba(18, 20, 26, 0.95)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Button
              size="xs"
              radius="xl"
              variant={subTab === 'punishment-table' ? 'gradient' : 'subtle'}
              gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
              color={subTab === 'punishment-table' ? undefined : 'gray'}
              leftSection={<LuGavel size={14} />}
              onClick={() => setSubTab('punishment-table')}
            >
              Punishment Table (18)
            </Button>
            <Button
              size="xs"
              radius="xl"
              variant={subTab === 'commands-sits' ? 'gradient' : 'subtle'}
              gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
              color={subTab === 'commands-sits' ? undefined : 'gray'}
              leftSection={<LuTerminal size={14} />}
              onClick={() => setSubTab('commands-sits')}
            >
              Commands, Binds &amp; Sits
            </Button>
            <Button
              size="xs"
              radius="xl"
              variant={subTab === 'failbase-guide' ? 'gradient' : 'subtle'}
              gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
              color={subTab === 'failbase-guide' ? undefined : 'gray'}
              leftSection={<LuLayers size={14} />}
              onClick={() => setSubTab('failbase-guide')}
            >
              Fail-Base Quick-Check
            </Button>
          </Group>
        </Group>

        {/* =================================================================
            TAB 1: FULL PUNISHMENT GUIDELINES TABLE (ALL 18 OFFENCES)
           ================================================================= */}
        {subTab === 'punishment-table' && (
          <Stack gap="lg">
            {/* Key Punishment Rules Strip */}
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="sm">
              <Paper
                p="md"
                style={{
                  borderRadius: 16,
                  background: 'rgba(20, 184, 166, 0.08)',
                  border: '1px solid rgba(45, 212, 191, 0.28)',
                }}
              >
                <Text fw={800} size="xs" c="teal.3" tt="uppercase">
                  1. Warning Expiration Rule
                </Text>
                <Text size="xs" c="gray.2" mt={4}>
                  Warnings only start to expire <strong>after the punishment has been fully served</strong> (e.g. after the ban/jail ends).
                </Text>
              </Paper>

              <Paper
                p="md"
                style={{
                  borderRadius: 16,
                  background: 'rgba(59, 130, 246, 0.08)',
                  border: '1px solid rgba(59, 130, 246, 0.28)',
                }}
              >
                <Text fw={800} size="xs" c="blue.3" tt="uppercase">
                  2. Offence Stacking
                </Text>
                <Text size="xs" c="gray.2" mt={4}>
                  Only <strong>RDM, ARDM, and RDA</strong> stack (up to 4x in one sit = 1 warn escalated by count). 5+ counts = Mass (MRDM/MRDA).
                </Text>
              </Paper>

              <Paper
                p="md"
                style={{
                  borderRadius: 16,
                  background: 'rgba(249, 115, 22, 0.08)',
                  border: '1px solid rgba(251, 146, 60, 0.28)',
                }}
              >
                <Text fw={800} size="xs" c="orange.3" tt="uppercase">
                  3. LTAP Conversion
                </Text>
                <Text size="xs" c="gray.2" mt={4}>
                  Leaving to Avoid Punishment adds <strong>+ LTAP</strong>, escalates by <strong>+1 offence</strong>, and converts non-ban punishments into a <strong>Jail</strong>.
                </Text>
              </Paper>

              <Paper
                p="md"
                style={{
                  borderRadius: 16,
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(248, 113, 113, 0.28)',
                }}
              >
                <Text fw={800} size="xs" c="red.3" tt="uppercase">
                  4. Ban Clearance (S-Mod+)
                </Text>
                <Text size="xs" c="gray.2" mt={4}>
                  <strong>T-Mod &amp; Mod cannot ban.</strong> Issue the <Code>!warn</Code> first, then ask an <strong>S-Mod+</strong> to execute the server ban.
                </Text>
              </Paper>
            </SimpleGrid>

            {/* Search + Full Matrix Table */}
            <Paper
              p="xl"
              radius="lg"
              style={{
                borderRadius: 18,
                background: 'rgba(16, 18, 24, 0.92)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <Group justify="space-between" align="center" mb="md" wrap="wrap">
                <Box>
                  <Text fw={800} size="md" c="white">
                    Complete Mutiny Punishment Matrix (1st – 10th Offence)
                  </Text>
                  <Text size="xs" c="dimmed">
                    All 18 official offences, penalty points, expiry durations, and step-by-step escalations.
                  </Text>
                </Box>
                <TextInput
                  placeholder="Filter offence (e.g. RDM, NLR, 1.1, FailRP)..."
                  leftSection={<LuSearch size={15} />}
                  radius="xl"
                  size="sm"
                  value={tableSearch}
                  onChange={e => setTableSearch(e.currentTarget.value)}
                  w={300}
                />
              </Group>

              <ScrollArea type="auto" offsetScrollbars>
                <Table
                  striped
                  highlightOnHover
                  withTableBorder
                  withColumnBorders
                  style={{ minWidth: 1280 }}
                >
                  <Table.Thead style={{ background: 'rgba(255, 104, 38, 0.12)' }}>
                    <Table.Tr>
                      <Table.Th style={{ minWidth: 185, color: '#fff' }}>Offence</Table.Th>
                      <Table.Th style={{ width: 70, textAlign: 'center', color: '#fff' }}>Pts</Table.Th>
                      <Table.Th style={{ width: 95, textAlign: 'center', color: '#fff' }}>Expires</Table.Th>
                      {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'].map(lbl => (
                        <Table.Th key={lbl} style={{ textAlign: 'center', color: '#ff912d', fontSize: 12 }}>
                          [{lbl}]
                        </Table.Th>
                      ))}
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {filteredPunishments.map(rule => (
                      <Table.Tr key={rule.id}>
                        <Table.Td>
                          <Group gap={6} wrap="nowrap">
                            <Text fw={800} size="xs" c="white">
                              {rule.shortName}
                            </Text>
                            {rule.stackable && (
                              <Badge color="teal" variant="light" size="xs" radius="xl">
                                Stackable
                              </Badge>
                            )}
                          </Group>
                          <Text size="11px" c="dimmed" lineClamp={1}>
                            {rule.name}
                          </Text>
                        </Table.Td>
                        <Table.Td style={{ textAlign: 'center' }}>
                          <Badge color="orange" variant="light" size="sm" radius="xl">
                            {rule.points}
                          </Badge>
                        </Table.Td>
                        <Table.Td style={{ textAlign: 'center' }}>
                          <Text size="xs" c="gray.3" fw={600}>
                            {rule.expires}
                          </Text>
                        </Table.Td>
                        {rule.steps.map(step => (
                          <Table.Td
                            key={step.level}
                            style={{
                              textAlign: 'center',
                              background: step.requiresSlt
                                ? 'rgba(220, 38, 38, 0.13)'
                                : undefined,
                            }}
                          >
                            <Text
                              size="11px"
                              fw={step.requiresSlt ? 700 : 500}
                              c={
                                step.requiresSlt
                                  ? 'red.3'
                                  : step.punishment === '↑'
                                    ? 'dimmed'
                                    : 'gray.2'
                              }
                            >
                              {step.punishment}
                            </Text>
                          </Table.Td>
                        ))}
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </ScrollArea>
            </Paper>
          </Stack>
        )}

        {/* =================================================================
            TAB 2: COMMANDS, KEYBINDS, CHAT TARGETING & SIT WORKFLOW
           ================================================================= */}
        {subTab === 'commands-sits' && (
          <Stack gap="lg">
            {/* Rule 1.7 & Sit Golden Rules */}
            <Paper
              p="xl"
              radius="lg"
              style={{
                borderRadius: 18,
                background: 'linear-gradient(145deg, rgba(20, 184, 166, 0.12), rgba(15, 18, 24, 0.95))',
                border: '1px solid rgba(45, 212, 191, 0.35)',
              }}
            >
              <Group gap="xs" mb="xs">
                <LuShieldCheck size={20} color="#2dd4bf" />
                <Text fw={800} size="md" c="white">
                  Rule 1.7 — Leniency &amp; Sit Golden Rules (Non-Negotiable)
                </Text>
              </Group>
              <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md" mt="sm">
                <Box p="sm" style={{ borderRadius: 12, background: 'rgba(0,0,0,0.3)' }}>
                  <Text fw={700} size="xs" c="teal.3">1. Leniency First (Rule 1.7)</Text>
                  <Text size="xs" c="gray.3" mt={4}>
                    Mutiny is built around leniency. Educate players and resolve sits amicably with verbal warnings whenever reasonable rather than hunting for warns.
                  </Text>
                </Box>
                <Box p="sm" style={{ borderRadius: 12, background: 'rgba(0,0,0,0.3)' }}>
                  <Text fw={700} size="xs" c="orange.3">2. F11 Sits &amp; !spectate</Text>
                  <Text size="xs" c="gray.3" mt={4}>
                    Always take sits from the <strong>bottom of F11</strong> (oldest waiting first). Avoid using Staff on Duty to fly around — use <Code>!spectate</Code> instead.
                  </Text>
                </Box>
                <Box p="sm" style={{ borderRadius: 12, background: 'rgba(0,0,0,0.3)' }}>
                  <Text fw={700} size="xs" c="blue.3">3. T-Mod Ticket &amp; Conflict Rules</Text>
                  <Text size="xs" c="gray.3" mt={4}>
                    Never handle your own RDM/sit if you were involved. Trial Moderators must not take Discord tickets unless requested (trained upon promotion).
                  </Text>
                </Box>
              </SimpleGrid>
            </Paper>

            {/* Essential Console Binds + Chat Targeting Symbols */}
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
              {/* Essential Console Binds */}
              <Paper
                p="xl"
                radius="lg"
                style={{
                  borderRadius: 18,
                  background: 'rgba(18, 20, 26, 0.9)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                }}
              >
                <Group gap="xs" mb="md">
                  <LuKeyboard size={18} color="#ff6826" />
                  <Text fw={800} size="md" c="white">
                    Essential F10 Console Binds
                  </Text>
                </Group>
                <Stack gap="sm">
                  {ESSENTIAL_BINDS.map(b => (
                    <Box
                      key={b.name}
                      p="sm"
                      style={{
                        borderRadius: 12,
                        background: 'rgba(255, 255, 255, 0.025)',
                        border: '1px solid rgba(255, 255, 255, 0.07)',
                      }}
                    >
                      <Group justify="space-between" align="center" mb={4}>
                        <Text size="xs" fw={700} c="white">
                          {b.name}
                        </Text>
                        <CopyButton value={b.command} timeout={1600}>
                          {({ copied, copy }) => (
                            <Button
                              size="compact-xs"
                              radius="xl"
                              color={copied ? 'teal' : 'orange'}
                              variant={copied ? 'filled' : 'light'}
                              leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                              onClick={copy}
                            >
                              {copied ? 'Copied' : 'Copy Bind'}
                            </Button>
                          )}
                        </CopyButton>
                      </Group>
                      <Code block style={{ fontSize: 12, background: 'rgba(0,0,0,0.4)', color: '#fff' }}>
                        {b.command}
                      </Code>
                      <Text size="11px" c="dimmed" mt={4}>
                        {b.tip}
                      </Text>
                    </Box>
                  ))}
                </Stack>
              </Paper>

              {/* Chat Targeting Symbols */}
              <Paper
                p="xl"
                radius="lg"
                style={{
                  borderRadius: 18,
                  background: 'rgba(18, 20, 26, 0.9)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                }}
              >
                <Group gap="xs" mb="md">
                  <LuTerminal size={18} color="#ff6826" />
                  <Text fw={800} size="md" c="white">
                    Chat Targeting Symbols (@, *, ^, &quot;&quot;)
                  </Text>
                </Group>
                <Stack gap="sm">
                  {CHAT_TARGETING_RULES.map(rule => (
                    <Box
                      key={rule.symbol}
                      p="sm"
                      style={{
                        borderRadius: 12,
                        background: 'rgba(255, 255, 255, 0.025)',
                        border: '1px solid rgba(255, 255, 255, 0.07)',
                      }}
                    >
                      <Group justify="space-between" align="center" mb={4}>
                        <Group gap="xs">
                          <Badge color={rule.color} variant="filled" size="sm" radius="md">
                            {rule.symbol}
                          </Badge>
                          <Text size="xs" fw={700} c="white">
                            {rule.meaning}
                          </Text>
                        </Group>
                        <Code style={{ fontSize: 11, background: 'rgba(0,0,0,0.4)' }}>
                          {rule.example}
                        </Code>
                      </Group>
                      <Text size="xs" c="dimmed">
                        {rule.detail}
                      </Text>
                    </Box>
                  ))}

                  {/* Time Expressions & Ban Format */}
                  <Box
                    p="sm"
                    style={{
                      borderRadius: 12,
                      background: 'rgba(255, 104, 38, 0.08)',
                      border: '1px solid rgba(255, 104, 38, 0.28)',
                    }}
                  >
                    <Text size="xs" fw={700} c="orange.3" mb={6}>
                      Quick Time Expressions &amp; Official Ban Format
                    </Text>
                    <Group gap={6} mb={8}>
                      {QUICK_TIME_EXPRESSIONS.map(t => (
                        <Badge key={t.expr} color="gray" variant="light" size="xs" radius="xl">
                          {t.expr} = {t.meaning}
                        </Badge>
                      ))}
                    </Group>
                    <Code block style={{ fontSize: 11, background: 'rgba(0,0,0,0.4)', color: '#fff' }}>
                      Reason | Number of Offence | Appeal @ discord.gg/mutiny
                    </Code>
                  </Box>
                </Stack>
              </Paper>
            </SimpleGrid>

            {/* Full Trial Moderator Commands Directory */}
            <Paper
              p="xl"
              radius="lg"
              style={{
                borderRadius: 18,
                background: 'rgba(18, 20, 26, 0.9)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <Group justify="space-between" align="center" mb="md" wrap="wrap">
                <Box>
                  <Text fw={800} size="md" c="white">
                    Trial Moderator &amp; Moderator Chat Commands ({TRIAL_MODERATOR_COMMANDS.length})
                  </Text>
                  <Text size="xs" c="dimmed">
                    Search any command syntax or click Copy to paste into Garry&apos;s Mod chat.
                  </Text>
                </Box>
                <TextInput
                  placeholder="Search commands (e.g. !jail, !dmgban, !spectate)..."
                  leftSection={<LuSearch size={14} />}
                  size="xs"
                  radius="xl"
                  value={cmdSearch}
                  onChange={e => setCmdSearch(e.currentTarget.value)}
                  w={280}
                />
              </Group>

              <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
                {filteredCommands.map(cmd => (
                  <Box
                    key={cmd.command}
                    p="sm"
                    style={{
                      borderRadius: 12,
                      background: 'rgba(255, 255, 255, 0.025)',
                      border: '1px solid rgba(255, 255, 255, 0.07)',
                    }}
                  >
                    <Group justify="space-between" align="center" mb={4}>
                      <Code style={{ fontWeight: 700, color: '#ff912d', background: 'rgba(255,104,38,0.12)' }}>
                        {cmd.syntax}
                      </Code>
                      <CopyButton value={cmd.command} timeout={1500}>
                        {({ copied, copy }) => (
                          <Button
                            size="compact-xs"
                            radius="xl"
                            variant="subtle"
                            color={copied ? 'teal' : 'gray'}
                            onClick={copy}
                          >
                            {copied ? 'Copied' : 'Copy'}
                          </Button>
                        )}
                      </CopyButton>
                    </Group>
                    <Text size="xs" c="dimmed">
                      {cmd.description}
                    </Text>
                  </Box>
                ))}
              </SimpleGrid>
            </Paper>
          </Stack>
        )}

        {/* =================================================================
            TAB 3: FAIL-BASE & RAID QUICK-CHECK GUIDE
           ================================================================= */}
        {subTab === 'failbase-guide' && (
          <Stack gap="lg">
            <Paper
              p="lg"
              radius="lg"
              style={{
                borderRadius: 16,
                background: 'rgba(249, 115, 22, 0.1)',
                border: '1px solid rgba(251, 146, 60, 0.35)',
              }}
            >
              <Group gap="sm" align="flex-start" wrap="nowrap">
                <LuShieldAlert size={20} color="#fb923c" style={{ flexShrink: 0, marginTop: 2 }} />
                <Box>
                  <Text fw={700} size="sm" c="white">
                    Always Equip the Admin Keypad Tool First When Inspecting a Base
                  </Text>
                  <Text size="xs" c="gray.3" mt={2}>
                    Note: Even if a player claims a Senior Admin &ldquo;approved&rdquo; their base, an illegal fail-base is still invalid and must be fixed.
                  </Text>
                </Box>
              </Group>
            </Paper>

            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
              {FAILBASE_CATEGORIES.map(cat => (
                <Paper
                  key={cat.title}
                  p="xl"
                  radius="lg"
                  style={{
                    borderRadius: 18,
                    background: 'rgba(18, 20, 26, 0.9)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                  }}
                >
                  <Group justify="space-between" align="center" mb="md">
                    <Text fw={800} size="md" c="white">
                      {cat.title}
                    </Text>
                    <Badge color={cat.color} variant="light" radius="xl">
                      {cat.badge}
                    </Badge>
                  </Group>

                  <Stack gap="xs">
                    {cat.rules.map(r => (
                      <Box
                        key={r.label}
                        p="sm"
                        style={{
                          borderRadius: 12,
                          background: 'rgba(255, 255, 255, 0.025)',
                          border: '1px solid rgba(255, 255, 255, 0.06)',
                        }}
                      >
                        <Text fw={700} size="xs" c="white">
                          {r.label}
                        </Text>
                        <Text size="xs" c="dimmed" mt={2} style={{ lineHeight: 1.5 }}>
                          {r.detail}
                        </Text>
                      </Box>
                    ))}
                  </Stack>
                </Paper>
              ))}
            </SimpleGrid>

            {/* Whitelisted Free-Build Areas */}
            <Paper
              p="xl"
              radius="lg"
              style={{
                borderRadius: 18,
                background: 'rgba(18, 20, 26, 0.9)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <Group justify="space-between" align="center" mb="md">
                <Box>
                  <Text fw={800} size="md" c="white">
                    Whitelisted Free-Build Locations (5 Exceptions)
                  </Text>
                  <Text size="xs" c="dimmed">
                    Spawn and non-whitelisted tunnels are strictly off-limits for building. Only these 5 areas permit free-building:
                  </Text>
                </Box>
                <Badge color="teal" variant="light" radius="xl">
                  5 Whitelisted Zones
                </Badge>
              </Group>

              <SimpleGrid cols={{ base: 1, sm: 2, md: 5 }} spacing="sm">
                {WHITELISTED_BUILD_AREAS.map(area => (
                  <Box
                    key={area.title}
                    p="md"
                    style={{
                      borderRadius: 14,
                      background: 'rgba(20, 184, 166, 0.07)',
                      border: '1px solid rgba(45, 212, 191, 0.25)',
                    }}
                  >
                    <Text fw={700} size="xs" c="teal.2">
                      {area.title}
                    </Text>
                    <Text size="11px" c="dimmed" mt={4}>
                      {area.note}
                    </Text>
                  </Box>
                ))}
              </SimpleGrid>
            </Paper>
          </Stack>
        )}
      </Stack>
    </Container>
  );
}
