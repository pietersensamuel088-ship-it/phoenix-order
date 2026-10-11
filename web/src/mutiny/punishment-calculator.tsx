import React, { useMemo, useState } from 'react';
import {
  ActionIcon, Alert, Badge, Box, Button, Container, CopyButton,
  Group, Paper, SimpleGrid, Stack, Switch,
  Text, TextInput, Tooltip,
} from '@mantine/core';
import {
  LuArrowRight, LuCheck, LuClock, LuCopy,
  LuFlame, LuLayers, LuRotateCcw, LuSearch, LuShieldAlert,
  LuTerminal, LuUserX, LuX,
} from 'react-icons/lu';
import {
  computeLtapJailConversion,
  PUNISHMENT_RULES,
  PunishmentRule,
} from './punishment-data';

export function PunishmentCalculatorTab() {
  const [search, setSearch] = useState('');
  const [selectedRuleId, setSelectedRuleId] = useState<string>('rdm');
  const [priorWarnings, setPriorWarnings] = useState<number>(0);
  const [stackCount, setStackCount] = useState<number>(1);
  const [isLtap, setIsLtap] = useState<boolean>(false);

  const selectedRule = useMemo(
    () => PUNISHMENT_RULES.find(r => r.id === selectedRuleId) || PUNISHMENT_RULES[0],
    [selectedRuleId]
  );

  const handleSelectRule = (rule: PunishmentRule) => {
    setSelectedRuleId(rule.id);
    if (!rule.stackable) {
      setStackCount(1);
    }
  };

  const handleReset = () => {
    setPriorWarnings(0);
    setStackCount(1);
    setIsLtap(false);
  };

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return PUNISHMENT_RULES;
    return PUNISHMENT_RULES.filter(
      rule =>
        rule.name.toLowerCase().includes(q) ||
        rule.shortName.toLowerCase().includes(q) ||
        (rule.subtitle && rule.subtitle.toLowerCase().includes(q))
    );
  }, [search]);

  // Core calculation logic
  const calc = useMemo(() => {
    const effectiveStack = selectedRule.stackable ? Math.max(1, stackCount) : 1;
    const baseLevel = priorWarnings + effectiveStack;
    const ltapAdded = isLtap ? 1 : 0;
    const rawLevel = baseLevel + ltapAdded;
    const clampedLevel = Math.min(10, Math.max(1, rawLevel));
    const rawStep = selectedRule.steps[clampedLevel - 1];

    const isAutoEscalated = Boolean(
      rawStep.escalateTo &&
      (rawStep.punishment.toLowerCase().startsWith('n/a') ||
        rawStep.punishment.toLowerCase().startsWith('(escalate'))
    );

    const finalLevel = isAutoEscalated && rawStep.escalateTo ? rawStep.escalateTo : clampedLevel;
    const finalStep = selectedRule.steps[finalLevel - 1];

    const finalPunishmentText = isLtap
      ? computeLtapJailConversion(finalStep.punishment)
      : finalStep.punishment;

    const requiresSlt = Boolean(finalStep.requiresSlt || rawStep.requiresSlt);

    const stackSuffix = selectedRule.stackable && effectiveStack > 1 ? ` x${effectiveStack}` : '';
    const ltapSuffix = isLtap ? ' + LTAP' : '';
    const offenceLabel = `${finalStep.label} Offence`;

    const warnCommand = `!warn <player> ${selectedRule.shortName}${stackSuffix}${ltapSuffix} (${offenceLabel})`;
    const summaryLine = `${selectedRule.name}${stackSuffix}${ltapSuffix} — ${finalStep.label} Offence: ${finalPunishmentText} + !warn`;

    return {
      effectiveStack,
      clampedLevel,
      finalLevel,
      rawStep,
      finalStep,
      isAutoEscalated,
      finalPunishmentText,
      requiresSlt,
      warnCommand,
      summaryLine,
      suggestMassRule: selectedRule.stackable && effectiveStack >= 5 && selectedRule.massEquivalentId,
    };
  }, [selectedRule, priorWarnings, stackCount, isLtap]);

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        {/* Clean Minimal Header */}
        <Group justify="space-between" align="center" wrap="wrap">
          <Box>
            <Text size="xl" fw={800} c="white" style={{ letterSpacing: '0.4px' }}>
              Punishment Calculator
            </Text>
            <Text size="sm" c="dimmed">
              Pick an offence and active warnings to get the exact punishment.
            </Text>
          </Box>

          <Button
            variant="subtle"
            color="gray"
            radius="xl"
            size="sm"
            leftSection={<LuRotateCcw size={15} />}
            onClick={handleReset}
          >
            Reset
          </Button>
        </Group>

        {/* STEP 1: Smooth Offence Picker */}
        <Paper
          p="xl"
          radius="lg"
          style={{
            background: 'rgba(20, 22, 28, 0.75)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 18,
          }}
        >
          <Stack gap="lg">
            <Group justify="space-between" align="center" wrap="wrap" gap="sm">
              <Text fw={700} size="md" c="white">
                1. Choose Offence
              </Text>

              <TextInput
                placeholder="Search offence…"
                leftSection={<LuSearch size={15} />}
                rightSection={
                  search ? (
                    <ActionIcon
                      size="xs"
                      variant="subtle"
                      color="gray"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                    >
                      <LuX size={13} />
                    </ActionIcon>
                  ) : undefined
                }
                value={search}
                onChange={e => setSearch(e.currentTarget.value)}
                radius="xl"
                size="sm"
                w={{ base: '100%', xs: 260 }}
              />
            </Group>

            <SimpleGrid cols={{ base: 2, xs: 3, sm: 4, md: 6 }} spacing="sm">
              {filteredRules.map(rule => {
                const isSelected = rule.id === selectedRule.id;
                return (
                  <Box
                    key={rule.id}
                    component="button"
                    type="button"
                    onClick={() => handleSelectRule(rule)}
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      padding: '14px 16px',
                      borderRadius: 14,
                      transition: 'all 160ms ease',
                      background: isSelected
                        ? 'linear-gradient(135deg, rgba(255, 104, 38, 0.24), rgba(240, 68, 24, 0.08))'
                        : 'rgba(255, 255, 255, 0.03)',
                      border: isSelected
                        ? '1.5px solid #ff6826'
                        : '1px solid rgba(255, 255, 255, 0.07)',
                      boxShadow: isSelected
                        ? '0 8px 24px rgba(255, 104, 38, 0.18)'
                        : 'none',
                    }}
                  >
                    <Text fw={700} size="sm" c={isSelected ? 'white' : 'gray.2'} truncate>
                      {rule.shortName}
                    </Text>
                    <Group gap={5} mt={6} align="center">
                      <LuClock size={11} color={isSelected ? '#ff985e' : '#73767d'} />
                      <Text size="xs" c={isSelected ? 'orange.2' : 'dimmed'}>
                        {rule.expires}
                      </Text>
                    </Group>
                  </Box>
                );
              })}
            </SimpleGrid>
          </Stack>
        </Paper>

        {/* STEP 2 & RESULT SIDE BY SIDE */}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl" style={{ alignItems: 'stretch' }}>
          {/* Left Card: Warnings, Stacking, LTAP */}
          <Paper
            p="xl"
            radius="lg"
            style={{
              background: 'rgba(20, 22, 28, 0.75)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 18,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <Stack gap="xl">
              {/* Active Warnings */}
              <Box>
                <Group justify="space-between" mb={6}>
                  <Text fw={700} size="md" c="white">
                    2. Active Warnings ({selectedRule.shortName})
                  </Text>
                  <Badge color="gray" variant="light" radius="xl" size="sm">
                    Expires: {selectedRule.expires}
                  </Badge>
                </Group>
                <Text size="xs" c="dimmed" mb="md">
                  How many active warnings does the player already have for this rule?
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
                        style={{
                          borderRadius: 12,
                          fontWeight: 700,
                          fontSize: 15,
                        }}
                      >
                        {num}
                      </Button>
                    );
                  })}
                </SimpleGrid>
              </Box>

              {/* Offence Stacking (Only shown cleanly when RDM, ARDM, or RDA is selected, or muted note otherwise) */}
              {selectedRule.stackable ? (
                <Box
                  p="md"
                  style={{
                    borderRadius: 14,
                    background: 'rgba(20, 184, 166, 0.07)',
                    border: '1px solid rgba(20, 184, 166, 0.25)',
                  }}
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
                        style={{ borderRadius: 10 }}
                      >
                        {count === 5 ? '5+' : `×${count}`}
                      </Button>
                    ))}
                  </SimpleGrid>

                  {calc.suggestMassRule && (
                    <Group justify="space-between" align="center" mt="sm" pt="xs" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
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
                  style={{
                    borderRadius: 14,
                    background: 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid rgba(255, 255, 255, 0.06)',
                  }}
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
                      Skips +1 offence &amp; converts punishment to Jail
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

          {/* Right Card: Big Clean Verdict Result */}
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
            <Stack gap="lg">
              {/* Top Badges */}
              <Group justify="space-between" align="center">
                <Badge
                  size="lg"
                  radius="xl"
                  variant="gradient"
                  gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                >
                  {calc.finalStep.label} Offence
                </Badge>

                <Group gap={6}>
                  {selectedRule.stackable && calc.effectiveStack > 1 && (
                    <Badge color="teal" variant="light" radius="xl">
                      ×{calc.effectiveStack} Stacked
                    </Badge>
                  )}
                  {isLtap && (
                    <Badge color="red" variant="filled" radius="xl">
                      LTAP Jail
                    </Badge>
                  )}
                </Group>
              </Group>

              {/* Main Punishment Display */}
              <Box py="sm">
                <Text size="xs" c="dimmed" fw={600} mb={6}>
                  {selectedRule.name}
                </Text>
                <Text
                  fw={800}
                  c="white"
                  style={{
                    fontSize: 'clamp(1.6rem, 2.8vw, 2.25rem)',
                    lineHeight: 1.2,
                    letterSpacing: '0.3px',
                  }}
                >
                  {calc.finalPunishmentText}
                </Text>

                {calc.isAutoEscalated && (
                  <Text size="xs" c="orange.3" mt="xs">
                    ↗ Escalated automatically from {calc.rawStep.label} to {calc.finalStep.label} Offence.
                  </Text>
                )}
              </Box>

              {/* SLT+ Banner if required */}
              {calc.requiresSlt && (
                <Paper
                  p="sm"
                  style={{
                    borderRadius: 12,
                    background: 'rgba(220, 38, 38, 0.2)',
                    border: '1px solid rgba(248, 113, 113, 0.45)',
                  }}
                >
                  <Group gap="xs" wrap="nowrap">
                    <LuShieldAlert size={18} color="#fca5a5" style={{ flexShrink: 0 }} />
                    <Text size="xs" c="red.1" fw={600}>
                      SLT+ Required: {calc.finalStep.sltNote || calc.rawStep.sltNote || 'Consult SLT+'}
                    </Text>
                  </Group>
                </Paper>
              )}

              {/* Mandatory !warn Box */}
              <Paper
                p="md"
                style={{
                  borderRadius: 14,
                  background: 'rgba(0, 0, 0, 0.35)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                }}
              >
                <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
                  <Box style={{ minWidth: 0 }}>
                    <Text size="xs" c="orange.4" fw={700} mb={2}>
                      Mandatory !warn
                    </Text>
                    <Text ff="monospace" size="sm" c="white" fw={600} truncate>
                      {calc.warnCommand}
                    </Text>
                  </Box>

                  <CopyButton value={calc.warnCommand} timeout={1600}>
                    {({ copied, copy }) => (
                      <Button
                        size="xs"
                        radius="xl"
                        variant={copied ? 'filled' : 'default'}
                        color={copied ? 'teal' : 'gray'}
                        leftSection={copied ? <LuCheck size={14} /> : <LuCopy size={14} />}
                        onClick={copy}
                      >
                        {copied ? 'Copied' : 'Copy !warn'}
                      </Button>
                    )}
                  </CopyButton>
                </Group>
              </Paper>
            </Stack>

            <CopyButton value={calc.summaryLine} timeout={1600}>
              {({ copied, copy }) => (
                <Button
                  mt="lg"
                  fullWidth
                  size="md"
                  radius="xl"
                  variant="gradient"
                  gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                  leftSection={copied ? <LuCheck size={16} /> : <LuCopy size={16} />}
                  onClick={copy}
                >
                  {copied ? 'Copied Full Punishment' : 'Copy Punishment Verdict'}
                </Button>
              )}
            </CopyButton>
          </Paper>
        </SimpleGrid>

        {/* Clean 10-Step Ladder Strip */}
        <Paper
          p="xl"
          radius="lg"
          style={{
            background: 'rgba(20, 22, 28, 0.75)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 18,
          }}
        >
          <Group justify="space-between" mb="md">
            <Text fw={700} size="sm" c="white">
              {selectedRule.name} — All 10 Escalation Steps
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
                      {step.label}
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
      </Stack>
    </Container>
  );
}
