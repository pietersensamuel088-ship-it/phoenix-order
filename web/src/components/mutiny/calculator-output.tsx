import { Badge, Box, Button, CopyButton, Group, Paper, SimpleGrid, Stack, Switch, Text, TextInput } from '@mantine/core';
import { LuArrowRight, LuCheck, LuCopy, LuLayers, LuShieldAlert, LuTerminal, LuUserX } from 'react-icons/lu';
import { PUNISHMENT_RULES } from './data/punishment-data';
import '../../styles/mutiny.css';
import type { CalculatorCtx } from './calculator-core';

export function OffenceCard({ priorWarnings, setPriorWarnings, stackCount, setStackCount, isLtap, setIsLtap, selectedRule, handleSelectRule, calc }: Pick<CalculatorCtx, 'priorWarnings' | 'setPriorWarnings' | 'stackCount' | 'setStackCount' | 'isLtap' | 'setIsLtap' | 'selectedRule' | 'handleSelectRule' | 'calc'>) {
  return (
    <>
        {/* Left Card: Offence Number, Stacking, LTAP */}
        <Paper
          p="xl"
          radius="lg"
          className="punishment-calculator-3"
        >
          <Stack gap="xl">
            {/* Active Warnings / Offence Number */}
            <Box>
              <Group justify="space-between" mb={6}>
                <Text fw={700} size="md" c="white">
                  3. Prior Active Warnings ({selectedRule.shortName})
                </Text>
                <Badge color="gray" variant="light" radius="xl" size="sm">
                  Expires: {selectedRule.expires}
                </Badge>
              </Group>
              <Text size="xs" c="dimmed" mb="md">
                Select active warnings on record (0 prior = [1st], 1 prior = [2nd], etc.)
              </Text>

              <SimpleGrid cols={5} spacing="xs">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => {
                  const active = priorWarnings === num;
                  return (
                    <Button
                      key={num}
                      size="md"
                      radius="md"
                      variant={active ? 'filled' : 'default'}
                      color={active ? 'ember' : 'gray'}
                      onClick={() => setPriorWarnings(num)}
                      className="punishment-calculator-4"
                    >
                      {num}
                    </Button>
                  );
                })}
              </SimpleGrid>
            </Box>

            {/* Offence Stacking */}
            {selectedRule.stackable ? (
              <Box
                p="md"
                className="punishment-calculator-5"
              >
                <Group justify="space-between" mb="xs">
                  <Group gap="xs">
                    <LuLayers size={16} color="#2dd4bf" />
                    <Text fw={700} size="sm" c="white">
                      Stack {selectedRule.shortName} Count
                    </Text>
                  </Group>
                  <Badge color="teal" variant="light" radius="xl">
                    1 Warn Only
                  </Badge>
                </Group>

                <SimpleGrid cols={5} spacing="xs" mt="sm">
                  {[1, 2, 3, 4, 5].map(count => (
                    <Button
                      key={count}
                      size="sm"
                      radius="md"
                      variant={stackCount === count ? 'filled' : 'default'}
                      color={count === 5 ? 'red' : stackCount === count ? 'teal' : 'gray'}
                      onClick={() => setStackCount(count)}
                      className="u-border-radius-10px"
                    >
                      {count === 5 ? '5+' : `×${count}`}
                    </Button>
                  ))}
                </SimpleGrid>

                {calc.suggestMassRule && (
                  <Group justify="space-between" align="center" mt="sm" pt="xs" className="u-border-top-1px-solid-rgba-255-255-255-0-08">
                    <Text size="xs" c="red.3" fw={600}>
                      5+ counts is {selectedRule.massEquivalentId?.toUpperCase()}
                    </Text>
                    <Button
                      size="compact-xs"
                      color="red"
                      radius="xl"
                      rightSection={<LuArrowRight size={12} />}
                      onClick={() => {
                        const massRule = PUNISHMENT_RULES.find(r => r.id === selectedRule.massEquivalentId);
                        if (massRule) handleSelectRule(massRule);
                      }}
                    >
                      Switch to {selectedRule.massEquivalentId?.toUpperCase()}
                    </Button>
                  </Group>
                )}
              </Box>
            ) : (
              <Group
                justify="space-between"
                px="md"
                py="sm"
                className="punishment-calculator-6"
              >
                <Text size="xs" c="dimmed">
                  Stacking is only enabled for RDM, ARDM, and RDA.
                </Text>
                <Badge color="gray" variant="outline" radius="xl" size="xs">
                  Single Offence
                </Badge>
              </Group>
            )}

            {/* LTAP Switch */}
            <Group
              justify="space-between"
              align="center"
              p="md"
              style={{
                borderRadius: 14,
                background: isLtap ? 'rgba(239, 68, 68, 0.12)' : 'rgba(255, 255, 255, 0.025)',
                border: isLtap ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid rgba(255, 255, 255, 0.07)',
                transition: 'all 150ms ease',
              }}
            >
              <Group gap="sm">
                <LuUserX size={18} color={isLtap ? '#f87171' : '#909296'} />
                <Box>
                  <Text fw={700} size="sm" c={isLtap ? 'red.2' : 'white'}>
                    Player LTAP&apos;d
                  </Text>
                  <Text size="xs" c="dimmed">
                    Adds + LTAP, skips +1 offence &amp; converts punishment to Jail
                  </Text>
                </Box>
              </Group>
              <Switch
                checked={isLtap}
                onChange={e => setIsLtap(e.currentTarget.checked)}
                color="red"
                size="md"
              />
            </Group>
          </Stack>
        </Paper>
    </>
  );
}

export function OutputCard({ isLtap, selectedRule, staffCanBan, staffRankName, calc }: Pick<CalculatorCtx, 'isLtap' | 'selectedRule' | 'staffCanBan' | 'staffRankName' | 'calc'>) {
  return (
    <>
        {/* Right Card: Prepared Command, Action Commands & Warning Description */}
        <Paper
          p="xl"
          radius="lg"
          style={{
            background: calc.requiresSlt
              ? 'linear-gradient(145deg, rgba(42, 16, 20, 0.9), rgba(17, 15, 19, 0.95))'
              : 'linear-gradient(145deg, rgba(28, 22, 20, 0.9), rgba(16, 17, 22, 0.95))',
            border: calc.requiresSlt
              ? '1.5px solid rgba(248, 113, 113, 0.5)'
              : '1.5px solid rgba(255, 104, 38, 0.45)',
            borderRadius: 18,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <Stack gap="md">
            {/* Top Badges */}
            <Group justify="space-between" align="center">
              <Group gap="xs">
                <Badge
                  size="lg"
                  radius="xl"
                  variant="gradient"
                  gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                >
                  [{calc.finalStep.label}]
                </Badge>
                <Badge color="orange" variant="light" radius="xl" size="lg">
                  {selectedRule.points} {selectedRule.points === 1 ? 'Point' : 'Points'}
                </Badge>
              </Group>

              <Group gap={6}>
                {selectedRule.stackable && calc.effectiveStack > 1 && (
                  <Badge color="teal" variant="light" radius="xl">
                    ×{calc.effectiveStack} Stacked
                  </Badge>
                )}
                {isLtap && (
                  <Badge color="red" variant="filled" radius="xl">
                    + LTAP
                  </Badge>
                )}
              </Group>
            </Group>

            {/* Main Punishment Display */}
            <Box py={4}>
              <Text size="xs" c="dimmed" fw={600} mb={4}>
                {selectedRule.name}
              </Text>
              <Text
                fw={800}
                c="white"
                className="punishment-calculator-7"
              >
                {calc.finalPunishmentText}
              </Text>

              {calc.isAutoEscalated && (
                <Text size="xs" c="orange.3" mt={6}>
                  ↗ Escalated automatically from [{calc.rawStep.label}] to [{calc.finalStep.label}].
                </Text>
              )}
            </Box>

            {/* SLT+ Banner if required */}
            {calc.requiresSlt && (
              <Paper
                p="sm"
                className="punishment-calculator-8"
              >
                <Group gap="xs" wrap="nowrap">
                  <LuShieldAlert size={18} color="#fca5a5" className="u-flex-shrink-0" />
                  <Text size="xs" c="red.1" fw={600}>
                    SLT+ Required: {calc.finalStep.sltNote || calc.rawStep.sltNote || 'Consult SLT+'}
                  </Text>
                </Group>
              </Paper>
            )}

            {/* Rank Ban Restriction Banner for T-Mod / Mod */}
            {calc.isServerBan && !staffCanBan && (
              <Paper
                p="sm"
                className="punishment-calculator-9"
              >
                <Group gap="xs" wrap="nowrap" align="flex-start">
                  <LuShieldAlert size={18} color="#fbbf24" className="punishment-calculator-10" />
                  <Box>
                    <Text size="xs" c="yellow.2" fw={700}>
                      S-Mod+ Ban Clearance Required ({staffRankName} Cannot Ban)
                    </Text>
                    <Text size="xs" c="yellow.1" mt={2}>
                      Trial Moderators &amp; Moderators cannot issue server bans. Issue the <b>!warn</b> command first, then copy the Ban Reason below and ask a <b>Senior Moderator (S-Mod)+</b> to execute the ban.
                    </Text>
                  </Box>
                </Group>
              </Paper>
            )}

            {/* 1. Prepared Warning Command Field + Copy Command Button */}
            <Paper
              p="md"
              className="punishment-calculator-11"
            >
              <Stack gap="xs">
                <Group justify="space-between" align="center">
                  <Text size="xs" c="orange.4" fw={700}>
                    1. Mandatory !warn Command
                  </Text>
                  <CopyButton value={calc.warnDescription} timeout={1600}>
                    {({ copied, copy }) => (
                      <Button
                        size="compact-xs"
                        radius="xl"
                        variant="subtle"
                        color={copied ? 'teal' : 'gray'}
                        leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                        onClick={copy}
                      >
                        {copied ? 'Copied Reason' : 'Copy Reason Only'}
                      </Button>
                    )}
                  </CopyButton>
                </Group>

                <TextInput
                  readOnly
                  value={calc.warnCommand}
                  styles={{
                    input: {
                      fontFamily: 'monospace',
                      fontWeight: 600,
                      background: 'rgba(255, 255, 255, 0.03)',
                      color: '#fff',
                      borderRadius: 10,
                    },
                  }}
                />

                <CopyButton value={calc.warnCommand} timeout={1800}>
                  {({ copied, copy }) => (
                    <Button
                      fullWidth
                      size="sm"
                      radius="xl"
                      variant="gradient"
                      gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                      leftSection={copied ? <LuCheck size={15} /> : <LuCopy size={15} />}
                      onClick={copy}
                    >
                      {copied ? 'Copied !warn Command!' : 'Copy !warn Command'}
                    </Button>
                  )}
                </CopyButton>
              </Stack>
            </Paper>

            {/* 2. Dynamic Punishment Action Commands (!dmgban, !jail, !jailid, !mute, !gag, !cpban, Ban Format) */}
            {calc.actionCommands.length > 0 && (
              <Paper
                p="md"
                className="punishment-calculator-12"
              >
                <Stack gap="sm">
                  <Group gap="xs">
                    <LuTerminal size={15} color="#ff6826" />
                    <Text size="xs" c="white" fw={700}>
                      2. Punishment Execution Commands
                    </Text>
                  </Group>

                  {calc.actionCommands.map((act, idx) => (
                    <Box
                      key={`${act.id}-${idx}`}
                      p="xs"
                      className="punishment-calculator-13"
                    >
                      <Stack gap={6}>
                        <Group justify="space-between" align="center">
                          <Badge color={act.badgeColor} variant="light" size="xs" radius="xl">
                            {act.label}
                          </Badge>
                          {act.note && (
                            <Text size="10px" c="dimmed">
                              {act.note}
                            </Text>
                          )}
                        </Group>

                        <Group gap="xs" wrap="nowrap">
                          <TextInput
                            readOnly
                            size="xs"
                            className="u-flex-1"
                            value={act.command}
                            styles={{
                              input: {
                                fontFamily: 'monospace',
                                fontWeight: 600,
                                background: 'rgba(255, 255, 255, 0.03)',
                                color: '#fff',
                                borderRadius: 8,
                              },
                            }}
                          />
                          <CopyButton value={act.command} timeout={1600}>
                            {({ copied, copy }) => (
                              <Button
                                size="xs"
                                radius="xl"
                                variant={copied ? 'filled' : 'default'}
                                color={copied ? 'teal' : 'gray'}
                                leftSection={copied ? <LuCheck size={13} /> : <LuCopy size={13} />}
                                onClick={copy}
                              >
                                {copied ? 'Copied' : 'Copy'}
                              </Button>
                            )}
                          </CopyButton>
                        </Group>

                        {/* Optional SteamID / Secondary Command (e.g. !jailid or !jblacklist) */}
                        {act.altCommand && (
                          <Group gap="xs" wrap="nowrap" mt={2}>
                            <Text size="11px" c="dimmed" fw={600} className="u-white-space-nowrap">
                              {act.altLabel}:
                            </Text>
                            <TextInput
                              readOnly
                              size="xs"
                              className="u-flex-1"
                              value={act.altCommand}
                              styles={{
                                input: {
                                  fontFamily: 'monospace',
                                  fontSize: 11,
                                  background: 'rgba(255, 255, 255, 0.02)',
                                  color: '#c8c9ce',
                                  borderRadius: 8,
                                },
                              }}
                            />
                            <CopyButton value={act.altCommand} timeout={1600}>
                              {({ copied, copy }) => (
                                <Button
                                  size="compact-xs"
                                  radius="xl"
                                  variant={copied ? 'filled' : 'subtle'}
                                  color={copied ? 'teal' : 'orange'}
                                  leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                                  onClick={copy}
                                >
                                  {copied ? 'Copied' : 'Copy'}
                                </Button>
                              )}
                            </CopyButton>
                          </Group>
                        )}
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </Paper>
            )}
          </Stack>
        </Paper>
    </>
  );
}
