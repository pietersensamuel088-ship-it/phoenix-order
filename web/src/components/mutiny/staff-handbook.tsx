import { useMemo, useState } from 'react';
import { Badge, Box, Button, Code, Container, CopyButton, Group, Paper, ScrollArea, SimpleGrid, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { LuBookOpen, LuCheck, LuCopy, LuGavel, LuKeyboard, LuLayers, LuSearch, LuShieldCheck, LuTerminal } from 'react-icons/lu';
import { PUNISHMENT_RULES, TRIAL_MODERATOR_COMMANDS } from './data/punishment-data';
import { FailbaseGuide } from './handbook-failbase';
import { QUICK_TIME_EXPRESSIONS, ESSENTIAL_BINDS, CHAT_TARGETING_RULES } from './data/handbook-data';
import '../../styles/mutiny.css';

type HandbookSubTab = 'punishment-table' | 'commands-sits' | 'failbase-guide';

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
            className="staff-handbook-1"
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
                className="staff-handbook-2"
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
                className="staff-handbook-3"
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
                className="staff-handbook-4"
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
                className="staff-handbook-5"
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
              className="staff-handbook-6"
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
                  className="u-min-width-1280px"
                >
                  <Table.Thead className="u-background-rgba-255-104-38-0-12">
                    <Table.Tr>
                      <Table.Th className="staff-handbook-7">Offence</Table.Th>
                      <Table.Th className="staff-handbook-8">Pts</Table.Th>
                      <Table.Th className="staff-handbook-9">Expires</Table.Th>
                      {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'].map(lbl => (
                        <Table.Th key={lbl} className="staff-handbook-10">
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
                        <Table.Td className="u-text-align-center">
                          <Badge color="orange" variant="light" size="sm" radius="xl">
                            {rule.points}
                          </Badge>
                        </Table.Td>
                        <Table.Td className="u-text-align-center">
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
              className="staff-handbook-11"
            >
              <Group gap="xs" mb="xs">
                <LuShieldCheck size={20} color="#2dd4bf" />
                <Text fw={800} size="md" c="white">
                  Rule 1.7 — Leniency &amp; Sit Golden Rules (Non-Negotiable)
                </Text>
              </Group>
              <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md" mt="sm">
                <Box p="sm" className="staff-handbook-12">
                  <Text fw={700} size="xs" c="teal.3">1. Leniency First (Rule 1.7)</Text>
                  <Text size="xs" c="gray.3" mt={4}>
                    Mutiny is built around leniency. Educate players and resolve sits amicably with verbal warnings whenever reasonable rather than hunting for warns.
                  </Text>
                </Box>
                <Box p="sm" className="staff-handbook-12">
                  <Text fw={700} size="xs" c="orange.3">2. F11 Sits &amp; !spectate</Text>
                  <Text size="xs" c="gray.3" mt={4}>
                    Always take sits from the <strong>bottom of F11</strong> (oldest waiting first). Avoid using Staff on Duty to fly around — use <Code>!spectate</Code> instead.
                  </Text>
                </Box>
                <Box p="sm" className="staff-handbook-12">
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
                className="staff-handbook-13"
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
                      className="staff-handbook-14"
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
                      <Code block className="staff-handbook-15">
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
                className="staff-handbook-13"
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
                      className="staff-handbook-14"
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
                        <Code className="staff-handbook-16">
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
                    className="staff-handbook-17"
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
                    <Code block className="staff-handbook-18">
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
              className="staff-handbook-13"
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
                    className="staff-handbook-14"
                  >
                    <Group justify="space-between" align="center" mb={4}>
                      <Code className="staff-handbook-19">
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
        {subTab === 'failbase-guide' && <FailbaseGuide />}
      </Stack>
    </Container>
  );
}
