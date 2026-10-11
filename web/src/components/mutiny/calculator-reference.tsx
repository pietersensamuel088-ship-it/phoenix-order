import { ActionIcon, Badge, Box, CopyButton, Group, Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import { LuCheck, LuCopy } from 'react-icons/lu';
import { TRIAL_MODERATOR_COMMANDS } from './data/punishment-data';
import '../../styles/mutiny.css';
import type { CalculatorCtx } from './calculator-core';

export function LadderStrip({ setPriorWarnings, setStackCount, setIsLtap, selectedRule, calc }: Pick<CalculatorCtx, 'setPriorWarnings' | 'setStackCount' | 'setIsLtap' | 'selectedRule' | 'calc'>) {
  return (
    <>
      {/* Clean 10-Step Ladder Strip */}
      <Paper
        p="xl"
        radius="lg"
        className="punishment-calculator-1"
      >
        <Group justify="space-between" mb="md">
          <Text fw={700} size="sm" c="white">
            {selectedRule.name} — All 10 Escalation Steps ({selectedRule.points} {selectedRule.points === 1 ? 'point' : 'points'})
          </Text>
          <Text size="xs" c="dimmed">
            Click any step to select it
          </Text>
        </Group>

        <SimpleGrid cols={{ base: 1, sm: 2, md: 5 }} spacing="xs">
          {selectedRule.steps.map(step => {
            const isCurrent = step.level === calc.finalLevel;
            return (
              <Box
                key={step.level}
                component="button"
                type="button"
                onClick={() => {
                  setIsLtap(false);
                  setStackCount(1);
                  setPriorWarnings(step.level - 1);
                }}
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  padding: '12px 14px',
                  borderRadius: 12,
                  transition: 'all 140ms ease',
                  background: isCurrent
                    ? 'rgba(255, 104, 38, 0.18)'
                    : 'rgba(255, 255, 255, 0.025)',
                  border: isCurrent
                    ? '1.5px solid #ff6826'
                    : '1px solid rgba(255, 255, 255, 0.06)',
                }}
              >
                <Group justify="space-between" mb={4}>
                  <Badge
                    size="xs"
                    radius="xl"
                    color={isCurrent ? 'orange' : step.requiresSlt ? 'red' : 'gray'}
                    variant={isCurrent ? 'filled' : 'light'}
                  >
                    [{step.label}]
                  </Badge>
                  {step.requiresSlt && (
                    <Text size="10px" c="red.4" fw={700}>
                      SLT+
                    </Text>
                  )}
                </Group>
                <Text size="xs" fw={isCurrent ? 700 : 500} c={isCurrent ? 'white' : 'gray.3'} lineClamp={2}>
                  {step.punishment}
                </Text>
              </Box>
            );
          })}
        </SimpleGrid>
      </Paper>
    </>
  );
}

export function ReferenceCard() {
  return (
    <>
      {/* Trial Moderator Commands & Time System Reference Card */}
      <Paper
        p="xl"
        radius="lg"
        className="punishment-calculator-1"
      >
        <Stack gap="lg">
          <Group justify="space-between" align="center" wrap="wrap">
            <Box>
              <Text fw={700} size="md" c="white">
                Trial Moderator Commands &amp; Time Format Reference
              </Text>
              <Text size="xs" c="dimmed">
                Quick expressions: <Text span ff="monospace" c="orange.3">1m</Text> (minute), <Text span ff="monospace" c="orange.3">1h</Text> (hour), <Text span ff="monospace" c="orange.3">1d</Text> (day), <Text span ff="monospace" c="orange.3">1w</Text> (week), <Text span ff="monospace" c="orange.3">1mo</Text> (month) · Ban format: <Text span ff="monospace" c="orange.3">Reason | Number of Offence | Appeal @ discord.gg/mutiny</Text>
              </Text>
            </Box>
          </Group>

          <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
            {TRIAL_MODERATOR_COMMANDS.map(cmd => (
              <Paper
                key={cmd.command}
                p="sm"
                className="punishment-calculator-14"
              >
                <Group justify="space-between" align="center" mb={2}>
                  <Text ff="monospace" size="xs" fw={700} c="orange.3">
                    {cmd.syntax}
                  </Text>
                  <CopyButton value={cmd.command} timeout={1400}>
                    {({ copied, copy }) => (
                      <ActionIcon
                        size="xs"
                        variant="subtle"
                        color={copied ? 'teal' : 'gray'}
                        onClick={copy}
                        aria-label={`Copy ${cmd.command}`}
                      >
                        {copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                      </ActionIcon>
                    )}
                  </CopyButton>
                </Group>
                <Text size="11px" c="dimmed">
                  {cmd.description}
                </Text>
              </Paper>
            ))}
          </SimpleGrid>
        </Stack>
      </Paper>
    </>
  );
}
