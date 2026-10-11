import React, { useMemo, useState } from 'react';
import {
  ActionIcon, Alert, Badge, Box, Button, Card, Container, CopyButton, Divider,
  Group, NumberInput, Paper, SegmentedControl, SimpleGrid, Stack, Switch,
  Text, TextInput, ThemeIcon, Title, Tooltip,
} from '@mantine/core';
import {
  LuArrowRight, LuCalculator, LuCheck, LuClock, LuCopy,
  LuFlame, LuLayers, LuRotateCcw, LuSearch, LuShieldAlert,
  LuTerminal, LuUserX,
} from 'react-icons/lu';
import { Eyebrow } from '../components';
import {
  computeLtapJailConversion,
  OFFENCE_CATEGORIES,
  PUNISHMENT_RULES,
  PunishmentRule,
} from './punishment-data';

export function PunishmentCalculatorTab() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [selectedRuleId, setSelectedRuleId] = useState<string>('rdm');
  const [priorWarnings, setPriorWarnings] = useState<number>(0);
  const [stackCount, setStackCount] = useState<number>(1);
  const [isLtap, setIsLtap] = useState<boolean>(false);
  const [playerTarget, setPlayerTarget] = useState<string>('');

  const selectedRule = useMemo(
    () => PUNISHMENT_RULES.find(r => r.id === selectedRuleId) || PUNISHMENT_RULES[0],
    [selectedRuleId]
  );

  // Reset stackCount to 1 when switching to a non-stackable rule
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
    setPlayerTarget('');
  };

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PUNISHMENT_RULES.filter(rule => {
      if (category !== 'all' && rule.category !== category) return false;
      if (!q) return true;
      return (
        rule.name.toLowerCase().includes(q) ||
        rule.shortName.toLowerCase().includes(q) ||
        (rule.subtitle && rule.subtitle.toLowerCase().includes(q)) ||
        rule.steps.some(s => s.punishment.toLowerCase().includes(q))
      );
    });
  }, [search, category]);

  // Core calculation logic
  const calc = useMemo(() => {
    const effectiveStack = selectedRule.stackable ? Math.max(1, stackCount) : 1;
    const baseLevel = priorWarnings + effectiveStack; // e.g., 0 prior + 1 count = 1st offence; 0 prior + 3 stack = 3rd offence
    const ltapAdded = isLtap ? 1 : 0;
    const rawLevel = baseLevel + ltapAdded;
    const clampedLevel = Math.min(10, Math.max(1, rawLevel));
    const rawStep = selectedRule.steps[clampedLevel - 1];

    // Check if this step automatically escalates to a higher offence (e.g. N/A Escalate to 8th/9th/10th)
    const isAutoEscalated = Boolean(
      rawStep.escalateTo &&
      rawStep.punishment.toLowerCase().startsWith('n/a') ||
      rawStep.punishment.toLowerCase().startsWith('(escalate')
    );

    const finalLevel = isAutoEscalated && rawStep.escalateTo ? rawStep.escalateTo : clampedLevel;
    const finalStep = selectedRule.steps[finalLevel - 1];

    // Special case: Spawn Exploiting 4th offence says "2mo Ban (Escalate to 8th Offense)"
    const hasSecondaryEscalationNote = Boolean(rawStep.escalateTo && !isAutoEscalated);

    // LTAP Jail Conversion
    const finalPunishmentText = isLtap
      ? computeLtapJailConversion(finalStep.punishment)
      : finalStep.punishment;

    const requiresSlt = Boolean(finalStep.requiresSlt || rawStep.requiresSlt);

    // Build !warn reason
    const stackSuffix = selectedRule.stackable && effectiveStack > 1 ? ` x${effectiveStack}` : '';
    const ltapSuffix = isLtap ? ' + LTAP' : '';
    const offenceLabel = `${finalStep.label} Offence`;
    const targetPlaceholder = playerTarget.trim() || '<player>';

    const warnReason = `${selectedRule.shortName}${stackSuffix}${ltapSuffix} (${offenceLabel})`;
    const warnCommand = `!warn ${targetPlaceholder} ${warnReason}`;
    const summaryLine = `${selectedRule.name}${stackSuffix}${ltapSuffix} — ${finalStep.label} Offence: ${finalPunishmentText} + !warn`;

    return {
      effectiveStack,
      baseLevel,
      rawLevel,
      clampedLevel,
      finalLevel,
      rawStep,
      finalStep,
      isAutoEscalated,
      hasSecondaryEscalationNote,
      finalPunishmentText,
      requiresSlt,
      warnReason,
      warnCommand,
      summaryLine,
      exceedsMax: rawLevel > 10,
      suggestMassRule: selectedRule.stackable && effectiveStack >= 5 && selectedRule.massEquivalentId,
    };
  }, [selectedRule, priorWarnings, stackCount, isLtap, playerTarget]);

  return (
    <Container size="xl" py="md">
      <Stack gap="lg">
        {/* Top Protocol Banner */}
        <Paper
          p={{ base: 'md', sm: 'lg' }}
          radius="md"
          style={{
            background: 'linear-gradient(135deg, rgba(28, 20, 18, 0.96) 0%, rgba(13, 14, 18, 0.98) 100%)',
            border: '1px solid rgba(255, 104, 38, 0.32)',
            boxShadow: '0 14px 40px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.07)',
          }}
        >
          <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
            <Box>
              <Group gap="xs" mb={4}>
                <ThemeIcon color="ember" variant="light" size="sm" radius="xl">
                  <LuCalculator size={14} />
                </ThemeIcon>
                <Eyebrow>Mutiny Disciplinary Engine</Eyebrow>
                <Badge color="orange" variant="filled" size="xs">Official Matrix</Badge>
              </Group>
              <Title order={2} tt="uppercase" style={{ letterSpacing: '0.8px' }}>
                Punishment Calculator
              </Title>
              <Text size="sm" c="dimmed" mt={2}>
                Select an offence, set the player&apos;s active warnings for that rule, and generate the exact punishment &amp; required <Text span ff="monospace" c="orange.3" fw={600}>!warn</Text> command.
              </Text>
            </Box>

            <Group gap="xs">
              <Button
                variant="default"
                size="xs"
                leftSection={<LuRotateCcw size={14} />}
                onClick={handleReset}
              >
                Reset Sit
              </Button>
            </Group>
          </Group>

          {/* 3 Mandatory Golden Rules Strip */}
          <SimpleGrid cols={{ base: 1, md: 3 }} spacing="sm" mt="md">
            <Paper
              p="xs"
              radius="sm"
              style={{
                background: 'rgba(255, 104, 38, 0.06)',
                border: '1px solid rgba(255, 104, 38, 0.2)',
              }}
            >
              <Group gap="xs" wrap="nowrap">
                <ThemeIcon color="orange" variant="light" size="md" radius="sm">
                  <LuClock size={16} />
                </ThemeIcon>
                <Box>
                  <Text size="xs" fw={700} c="orange.3" tt="uppercase">Active Warnings Only</Text>
                  <Text size="11px" c="dimmed" lh={1.35}>
                    Offence level is based on active warnings for the <strong>same rule</strong>. Expired warnings do not count.
                  </Text>
                </Box>
              </Group>
            </Paper>

            <Paper
              p="xs"
              radius="sm"
              style={{
                background: 'rgba(59, 130, 246, 0.06)',
                border: '1px solid rgba(59, 130, 246, 0.22)',
              }}
            >
              <Group gap="xs" wrap="nowrap">
                <ThemeIcon color="blue" variant="light" size="md" radius="sm">
                  <LuLayers size={16} />
                </ThemeIcon>
                <Box>
                  <Text size="xs" fw={700} c="blue.3" tt="uppercase">Mandatory !warn &amp; Stacking</Text>
                  <Text size="11px" c="dimmed" lh={1.35}>
                    Every punishment <strong>must</strong> include a <Text span ff="monospace">!warn</Text>. Only <strong>RDM, ARDM, and RDA</strong> can be stacked.
                  </Text>
                </Box>
              </Group>
            </Paper>

            <Paper
              p="xs"
              radius="sm"
              style={{
                background: 'rgba(239, 68, 68, 0.07)',
                border: '1px solid rgba(239, 68, 68, 0.24)',
              }}
            >
              <Group gap="xs" wrap="nowrap">
                <ThemeIcon color="red" variant="light" size="md" radius="sm">
                  <LuUserX size={16} />
                </ThemeIcon>
                <Box>
                  <Text size="xs" fw={700} c="red.3" tt="uppercase">LTAP Protocol</Text>
                  <Text size="11px" c="dimmed" lh={1.35}>
                    When a player LTAPs, skip to the next offence &amp; punishment. LTAP punishments <strong>convert to Jails</strong> for that duration.
                  </Text>
                </Box>
              </Group>
            </Paper>
          </SimpleGrid>
        </Paper>

        {/* Main Two-Column Workstation */}
        <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg" style={{ alignItems: 'start' }}>
          {/* LEFT COLUMN: Offence Selector + Sit Parameters */}
          <Stack gap="md">
            {/* Step 1: Select Offence */}
            <Card p="md" radius="md">
              <Stack gap="sm">
                <Group justify="space-between" align="center">
                  <Group gap="xs">
                    <Badge color="orange" variant="filled" size="sm" circle>1</Badge>
                    <Text fw={700} tt="uppercase" size="sm" style={{ letterSpacing: '0.6px' }}>
                      Select Offence Rule
                    </Text>
                  </Group>
                  <Text size="xs" c="dimmed">{filteredRules.length} of {PUNISHMENT_RULES.length} rules</Text>
                </Group>

                <TextInput
                  placeholder="Search offence (e.g. RDM, NLR, 1.1, Prop, Eco, Raid)…"
                  leftSection={<LuSearch size={15} />}
                  value={search}
                  onChange={e => setSearch(e.currentTarget.value)}
                  size="sm"
                />

                <SegmentedControl
                  fullWidth
                  size="xs"
                  value={category}
                  onChange={setCategory}
                  data={OFFENCE_CATEGORIES.map(c => ({ value: c.id, label: c.label }))}
                />

                <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="xs" mt={4}>
                  {filteredRules.map(rule => {
                    const isSelected = rule.id === selectedRule.id;
                    return (
                      <Paper
                        key={rule.id}
                        component="button"
                        type="button"
                        onClick={() => handleSelectRule(rule)}
                        p="xs"
                        radius="sm"
                        style={{
                          textAlign: 'left',
                          cursor: 'pointer',
                          transition: 'all 140ms ease',
                          background: isSelected
                            ? 'linear-gradient(135deg, rgba(255, 104, 38, 0.22), rgba(240, 68, 24, 0.08))'
                            : 'rgba(255, 255, 255, 0.025)',
                          border: isSelected
                            ? '1px solid #ff6826'
                            : '1px solid rgba(255, 255, 255, 0.07)',
                          boxShadow: isSelected ? '0 0 18px rgba(255, 104, 38, 0.22)' : 'none',
                        }}
                      >
                        <Group justify="space-between" align="flex-start" gap={4} wrap="nowrap">
                          <Text fw={700} size="xs" c={isSelected ? 'white' : 'gray.2'} lineClamp={1}>
                            {rule.shortName}
                          </Text>
                          {rule.stackable && (
                            <Badge color="teal" variant="light" size="10px" px={4}>
                              Stack
                            </Badge>
                          )}
                        </Group>
                        <Text size="10px" c="dimmed" lineClamp={1} mt={2}>
                          {rule.subtitle || rule.name}
                        </Text>
                        <Group gap={4} mt={6} align="center">
                          <LuClock size={10} color={rule.expires === 'No Expiry' ? '#ff6b6b' : '#909296'} />
                          <Text size="10px" c={rule.expires === 'No Expiry' ? 'red.4' : 'dimmed'} fw={500}>
                            {rule.expires}
                          </Text>
                        </Group>
                      </Paper>
                    );
                  })}
                </SimpleGrid>
              </Stack>
            </Card>

            {/* Step 2: Configure Sit Modifiers */}
            <Card p="md" radius="md">
              <Stack gap="md">
                <Group justify="space-between" align="center">
                  <Group gap="xs">
                    <Badge color="orange" variant="filled" size="sm" circle>2</Badge>
                    <Text fw={700} tt="uppercase" size="sm" style={{ letterSpacing: '0.6px' }}>
                      Player History &amp; Sit Modifiers
                    </Text>
                  </Group>
                  <Badge color="gray" variant="light" size="xs">
                    Warning Expiry: {selectedRule.expires}
                  </Badge>
                </Group>

                {/* Active Prior Warnings Stepper */}
                <Box>
                  <Group justify="space-between" mb={6}>
                    <Text size="xs" fw={700} tt="uppercase" c="gray.3">
                      Active Prior Warnings for {selectedRule.shortName}
                    </Text>
                    <Text size="xs" c="orange.4" fw={700}>
                      {priorWarnings === 0
                        ? '0 Prior (Clean Record)'
                        : `${priorWarnings} Active Warning${priorWarnings > 1 ? 's' : ''}`}
                    </Text>
                  </Group>
                  <Text size="11px" c="dimmed" mb="xs">
                    Only count active warnings for <strong>{selectedRule.name}</strong> within the last <strong>{selectedRule.expires}</strong>.
                  </Text>

                  <SimpleGrid cols={10} spacing={4}>
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => {
                      const active = priorWarnings === num;
                      return (
                        <Button
                          key={num}
                          size="compact-sm"
                          variant={active ? 'filled' : 'default'}
                          color={active ? 'ember' : 'gray'}
                          onClick={() => setPriorWarnings(num)}
                          style={{
                            fontWeight: 700,
                            padding: 0,
                            border: active ? '1px solid #ff6826' : undefined,
                          }}
                        >
                          {num}
                        </Button>
                      );
                    })}
                  </SimpleGrid>
                </Box>

                {/* Stacking Selector (Only enabled for RDM, ARDM, RDA) */}
                <Paper
                  p="sm"
                  radius="sm"
                  style={{
                    background: selectedRule.stackable
                      ? 'rgba(20, 184, 166, 0.06)'
                      : 'rgba(255, 255, 255, 0.02)',
                    border: selectedRule.stackable
                      ? '1px solid rgba(20, 184, 166, 0.28)'
                      : '1px solid rgba(255, 255, 255, 0.06)',
                  }}
                >
                  <Group justify="space-between" align="center" mb={selectedRule.stackable ? 'xs' : 0}>
                    <Group gap="xs">
                      <ThemeIcon
                        color={selectedRule.stackable ? 'teal' : 'gray'}
                        variant="light"
                        size="sm"
                      >
                        <LuLayers size={14} />
                      </ThemeIcon>
                      <Box>
                        <Text size="xs" fw={700}>
                          Offence Stacking ({selectedRule.shortName})
                        </Text>
                        <Text size="11px" c="dimmed">
                          {selectedRule.stackable
                            ? 'Multiple counts in one sit advance the punishment tier directly with 1 single !warn.'
                            : `${selectedRule.shortName} is NOT eligible to be stacked. Only RDM, ARDM, and RDA can stack.`}
                        </Text>
                      </Box>
                    </Group>
                    <Badge color={selectedRule.stackable ? 'teal' : 'gray'} variant="light" size="xs">
                      {selectedRule.stackable ? `×${stackCount} Count` : 'Not Stackable'}
                    </Badge>
                  </Group>

                  {selectedRule.stackable && (
                    <Stack gap="xs" mt="xs">
                      <SimpleGrid cols={5} spacing="xs">
                        {[1, 2, 3, 4, 5].map(count => (
                          <Button
                            key={count}
                            size="xs"
                            variant={stackCount === count ? 'filled' : 'default'}
                            color={count === 5 ? 'red' : stackCount === count ? 'teal' : 'gray'}
                            onClick={() => setStackCount(count)}
                          >
                            {count === 5 ? '5+ (Mass)' : `×${count}`}
                          </Button>
                        ))}
                      </SimpleGrid>

                      {calc.suggestMassRule && (
                        <Alert
                          color="red"
                          variant="light"
                          p="xs"
                          icon={<LuFlame size={16} />}
                          title={`5+ Consecutive ${selectedRule.shortName} = ${selectedRule.massEquivalentId?.toUpperCase()}`}
                        >
                          <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                            <Text size="xs">
                              {selectedRule.massEquivalentNote}. Switch directly to the mass offence rule:
                            </Text>
                            <Button
                              size="compact-xs"
                              color="red"
                              variant="filled"
                              rightSection={<LuArrowRight size={12} />}
                              onClick={() => {
                                const massRule = PUNISHMENT_RULES.find(r => r.id === selectedRule.massEquivalentId);
                                if (massRule) handleSelectRule(massRule);
                              }}
                            >
                              Switch to {selectedRule.massEquivalentId?.toUpperCase()}
                            </Button>
                          </Group>
                        </Alert>
                      )}
                    </Stack>
                  )}
                </Paper>

                {/* LTAP Toggle */}
                <Paper
                  p="sm"
                  radius="sm"
                  style={{
                    background: isLtap ? 'rgba(239, 68, 68, 0.12)' : 'rgba(255, 255, 255, 0.02)',
                    border: isLtap ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid rgba(255, 255, 255, 0.07)',
                  }}
                >
                  <Group justify="space-between" align="center" wrap="nowrap">
                    <Group gap="sm" wrap="nowrap">
                      <ThemeIcon color={isLtap ? 'red' : 'gray'} variant="light" size="md">
                        <LuUserX size={16} />
                      </ThemeIcon>
                      <Box>
                        <Group gap="xs">
                          <Text size="xs" fw={700} c={isLtap ? 'red.3' : undefined}>
                            LTAP (Left To Avoid Punishment)
                          </Text>
                          {isLtap && <Badge color="red" size="xs" variant="filled">+1 Offence &amp; Jail Convert</Badge>}
                        </Group>
                        <Text size="11px" c="dimmed">
                          Skips to the next offence level and converts the escalated punishment duration into a Jail.
                        </Text>
                      </Box>
                    </Group>
                    <Switch
                      checked={isLtap}
                      onChange={e => setIsLtap(e.currentTarget.checked)}
                      color="red"
                      size="md"
                      aria-label="Toggle LTAP"
                    />
                  </Group>
                </Paper>

                {/* Optional Player Name/SteamID for quick command generation */}
                <TextInput
                  label="Player Name or SteamID (Optional — fills !warn command)"
                  placeholder="e.g. STEAM_0:1:12345678 or PlayerName"
                  size="xs"
                  value={playerTarget}
                  onChange={e => setPlayerTarget(e.currentTarget.value)}
                />
              </Stack>
            </Card>
          </Stack>

          {/* RIGHT COLUMN: Live Verdict Card + Interactive Escalation Ladder */}
          <Stack gap="md">
            {/* Verdict Output Card */}
            <Paper
              p={{ base: 'md', sm: 'lg' }}
              radius="md"
              style={{
                background: calc.requiresSlt
                  ? 'linear-gradient(145deg, rgba(45, 16, 22, 0.96), rgba(18, 13, 17, 0.98))'
                  : 'linear-gradient(145deg, rgba(28, 22, 20, 0.97), rgba(14, 15, 19, 0.98))',
                border: calc.requiresSlt
                  ? '1px solid rgba(255, 75, 75, 0.55)'
                  : '1px solid rgba(255, 104, 38, 0.45)',
                boxShadow: calc.requiresSlt
                  ? '0 16px 40px rgba(220, 38, 38, 0.22)'
                  : '0 16px 40px rgba(255, 104, 38, 0.16)',
              }}
            >
              <Stack gap="md">
                <Group justify="space-between" align="flex-start" wrap="wrap">
                  <Box>
                    <Group gap="xs" mb={4}>
                      <Eyebrow>Calculated Verdict</Eyebrow>
                      <Badge color="orange" variant="light" size="xs">
                        Expires: {selectedRule.expires}
                      </Badge>
                      {selectedRule.stackable && calc.effectiveStack > 1 && (
                        <Badge color="teal" variant="filled" size="xs">
                          Stacked ×{calc.effectiveStack}
                        </Badge>
                      )}
                      {isLtap && (
                        <Badge color="red" variant="filled" size="xs">
                          LTAP Escalated
                        </Badge>
                      )}
                    </Group>
                    <Title order={3} tt="uppercase">
                      {selectedRule.name}
                    </Title>
                  </Box>

                  <Badge
                    size="xl"
                     radius="sm"
                    variant="gradient"
                    gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                    style={{ fontSize: 15, padding: '12px 14px' }}
                  >
                    {calc.finalStep.label} Offence
                  </Badge>
                </Group>

                {/* Breakdown Trail */}
                <Group gap={6} wrap="wrap">
                  <Badge variant="outline" color="gray" size="xs">
                    {priorWarnings} Prior Active
                  </Badge>
                  <Text size="xs" c="dimmed">+</Text>
                  <Badge variant="outline" color="teal" size="xs">
                    {calc.effectiveStack} Current Sit {calc.effectiveStack > 1 ? '(Stacked)' : ''}
                  </Badge>
                  {isLtap && (
                    <>
                      <Text size="xs" c="dimmed">+</Text>
                      <Badge variant="outline" color="red" size="xs">
                        1 LTAP Skip
                      </Badge>
                    </>
                  )}
                  <Text size="xs" c="dimmed">=</Text>
                  <Badge variant="light" color="orange" size="xs">
                    {calc.isAutoEscalated
                      ? `${calc.rawStep.label} → Escalated to ${calc.finalStep.label} Offence`
                      : `${calc.finalStep.label} Offence`}
                  </Badge>
                </Group>

                {/* Primary Punishment Box */}
                <Paper
                  p="md"
                  radius="md"
                  style={{
                    background: 'rgba(0, 0, 0, 0.38)',
                    border: '1px solid rgba(255, 104, 38, 0.35)',
                  }}
                >
                  <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                    <Box>
                      <Text size="11px" tt="uppercase" fw={700} c="dimmed" style={{ letterSpacing: '1px' }}>
                        Required Disciplinary Action
                      </Text>
                      <Title
                        order={2}
                        mt={4}
                        style={{
                          color: '#fff',
                          fontSize: 'clamp(1.35rem, 2.2vw, 1.85rem)',
                          letterSpacing: '0.4px',
                        }}
                      >
                        {calc.finalPunishmentText}
                      </Title>
                      {isLtap && (
                        <Text size="xs" c="red.3" mt={4}>
                          ⚡ LTAP Applied: Skipped from {selectedRule.steps[Math.max(0, calc.clampedLevel - 2)]?.label || '1st'} to {calc.finalStep.label} offence and converted to a Jail.
                        </Text>
                      )}
                      {calc.isAutoEscalated && (
                        <Text size="xs" c="orange.3" mt={4}>
                          ↗ Table Escalation Rule: {calc.rawStep.label} offence states &ldquo;{calc.rawStep.punishment}&rdquo; → automatically jumped to {calc.finalStep.label} offence.
                        </Text>
                      )}
                      {calc.hasSecondaryEscalationNote && (
                        <Text size="xs" c="orange.3" mt={4}>
                          ℹ️ Table Note: This step includes an escalation jump instruction to the {calc.rawStep.escalateTo}th Offence.
                        </Text>
                      )}
                    </Box>

                    <CopyButton value={calc.summaryLine} timeout={1800}>
                      {({ copied, copy }) => (
                        <Button
                          variant={copied ? 'filled' : 'default'}
                          color={copied ? 'teal' : 'gray'}
                          size="xs"
                          leftSection={copied ? <LuCheck size={14} /> : <LuCopy size={14} />}
                          onClick={copy}
                        >
                          {copied ? 'Copied Action' : 'Copy Verdict'}
                        </Button>
                      )}
                    </CopyButton>
                  </Group>
                </Paper>

                {/* SLT+ Consultation Alert if applicable */}
                {calc.requiresSlt && (
                  <Alert
                    color="red"
                    variant="filled"
                    radius="sm"
                    icon={<LuShieldAlert size={20} />}
                    title="SLT+ Consultation / Approval Required"
                    styles={{
                      root: {
                        background: 'linear-gradient(135deg, rgba(185, 28, 28, 0.9), rgba(127, 29, 29, 0.95))',
                        border: '1px solid rgba(252, 165, 165, 0.4)',
                      },
                    }}
                  >
                    <Text size="xs" c="white" fw={500}>
                      This offence level requires <strong>Senior Leadership Team (SLT+)</strong> intervention:{' '}
                      <strong>{calc.finalStep.sltNote || calc.rawStep.sltNote || calc.finalStep.punishment}</strong>. Do not finalize extended bans or economy wipes without SLT+ authorization.
                    </Text>
                  </Alert>
                )}

                {/* Mandatory !warn Command Generator */}
                <Paper
                  p="sm"
                  radius="sm"
                  style={{
                    background: 'rgba(255, 104, 38, 0.08)',
                    border: '1px dashed rgba(255, 104, 38, 0.4)',
                  }}
                >
                  <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                    <Box style={{ flex: 1, minWidth: 200 }}>
                      <Group gap={6} mb={2}>
                        <LuTerminal size={13} color="#ff6826" />
                        <Text size="11px" fw={700} tt="uppercase" c="orange.4">
                          Mandatory !warn Reminder (1 Warn Logged)
                        </Text>
                      </Group>
                      <Text ff="monospace" size="sm" fw={700} c="white">
                        {calc.warnCommand}
                      </Text>
                    </Box>

                    <CopyButton value={calc.warnCommand} timeout={1800}>
                      {({ copied, copy }) => (
                        <Button
                          size="xs"
                          variant="gradient"
                          gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                          leftSection={copied ? <LuCheck size={14} /> : <LuCopy size={14} />}
                          onClick={copy}
                        >
                          {copied ? 'Copied !warn' : 'Copy !warn'}
                        </Button>
                      )}
                    </CopyButton>
                  </Group>
                </Paper>
              </Stack>
            </Paper>

            {/* Full 10-Step Escalation Ladder for Selected Offence */}
            <Card p="md" radius="md">
              <Stack gap="xs">
                <Group justify="space-between" align="center" mb={4}>
                  <Box>
                    <Text fw={700} size="sm" tt="uppercase" style={{ letterSpacing: '0.5px' }}>
                      {selectedRule.name} — 10-Step Escalation Ladder
                    </Text>
                    <Text size="xs" c="dimmed">
                      Click any step below to jump directly to that offence level or copy its punishment line.
                    </Text>
                  </Box>
                  <Badge color="gray" variant="outline" size="xs">
                    10 of 10 Steps
                  </Badge>
                </Group>

                <Stack gap={6}>
                  {selectedRule.steps.map(step => {
                    const isCurrentFinal = step.level === calc.finalLevel;
                    const isCurrentRaw = step.level === calc.clampedLevel && calc.isAutoEscalated;
                    const copyLine = `${selectedRule.name} (${step.label} Offence): ${step.punishment} + !warn`;

                    return (
                      <Paper
                        key={step.level}
                        p="xs"
                        radius="sm"
                        onClick={() => {
                          // Set priorWarnings so that with current stack/ltap, or cleanly, it selects this step
                          setIsLtap(false);
                          setStackCount(1);
                          setPriorWarnings(step.level - 1);
                        }}
                        style={{
                          cursor: 'pointer',
                          transition: 'all 120ms ease',
                          background: isCurrentFinal
                            ? 'linear-gradient(90deg, rgba(255, 104, 38, 0.22), rgba(255, 104, 38, 0.06))'
                            : isCurrentRaw
                              ? 'rgba(255, 165, 0, 0.08)'
                              : 'rgba(255, 255, 255, 0.02)',
                          border: isCurrentFinal
                            ? '1px solid #ff6826'
                            : isCurrentRaw
                              ? '1px dashed rgba(255, 165, 0, 0.5)'
                              : '1px solid rgba(255, 255, 255, 0.06)',
                        }}
                      >
                        <Group justify="space-between" align="center" wrap="nowrap">
                          <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                            <Badge
                              color={isCurrentFinal ? 'orange' : step.requiresSlt ? 'red' : 'dark'}
                              variant={isCurrentFinal ? 'filled' : 'light'}
                              size="sm"
                              w={46}
                            >
                              {step.label}
                            </Badge>
                            <Text
                              size="sm"
                              fw={isCurrentFinal ? 700 : 500}
                              c={isCurrentFinal ? 'white' : 'gray.2'}
                              truncate
                            >
                              {step.punishment}
                            </Text>
                          </Group>

                          <Group gap={6} wrap="nowrap">
                            {step.requiresSlt && (
                              <Badge color="red" variant="light" size="xs">
                                SLT+
                              </Badge>
                            )}
                            {isCurrentFinal && (
                              <Badge color="orange" variant="filled" size="xs">
                                Active Step
                              </Badge>
                            )}
                            <CopyButton value={copyLine} timeout={1500}>
                              {({ copied, copy }) => (
                                <Tooltip label={copied ? 'Copied!' : 'Copy punishment line'}>
                                  <ActionIcon
                                    size="sm"
                                    variant="subtle"
                                    color={copied ? 'teal' : 'gray'}
                                    onClick={e => {
                                      e.stopPropagation();
                                      copy();
                                    }}
                                    aria-label={`Copy ${step.label} punishment`}
                                  >
                                    {copied ? <LuCheck size={14} /> : <LuCopy size={14} />}
                                  </ActionIcon>
                                </Tooltip>
                              )}
                            </CopyButton>
                          </Group>
                        </Group>
                      </Paper>
                    );
                  })}
                </Stack>
              </Stack>
            </Card>
          </Stack>
        </SimpleGrid>
      </Stack>
    </Container>
  );
}
