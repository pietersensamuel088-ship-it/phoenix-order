import React, { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon, Anchor, Avatar, Badge, Box, Button, Container, CopyButton,
  Divider, Group, Loader, Paper, SimpleGrid, Stack, Switch,
  Text, TextInput,
} from '@mantine/core';
import {
  LuArrowRight, LuCheck, LuClock, LuCopy,
  LuExternalLink, LuGamepad2, LuLayers, LuRotateCcw, LuSearch,
  LuShieldAlert, LuTerminal, LuUserX, LuX,
} from 'react-icons/lu';
import { api } from '../../lib/api';
import { MutinyMe } from './shared';
import {
  computeLtapJailConversion,
  generatePunishmentActionCommands,
  PUNISHMENT_RULES,
  PunishmentRule,
  TRIAL_MODERATOR_COMMANDS,
} from './data/punishment-data';

const STEAM_ID32_REGEX = /^STEAM_[0-5]:([01]):(\d+)$/i;
const STEAM_ID64_REGEX = /^7656\d{13}$/;
const STEAM_ID64_BASE = 76561197960265728n;

export interface ResolvedSteamPlayer {
  steam_id64: string;
  steam_id32?: string;
  persona_name: string | null;
  avatar_url: string | null;
  profile_url: string;
}

function validateSteamInput(raw: string): {
  valid: boolean;
  normalizedId: string;
  steamId64?: string;
  steamId32?: string;
  error?: string;
} {
  const val = raw.trim();
  if (!val) {
    return { valid: false, normalizedId: '', error: 'Enter the player’s SteamID32 or SteamID64.' };
  }

  const m32 = val.match(STEAM_ID32_REGEX);
  if (m32) {
    const y = BigInt(m32[1]);
    const z = BigInt(m32[2]);
    const id64 = (STEAM_ID64_BASE + z * 2n + y).toString();
    const id32 = `STEAM_0:${m32[1]}:${m32[2]}`;
    return {
      valid: true,
      normalizedId: id32,
      steamId64: id64,
      steamId32: id32,
    };
  }

  if (STEAM_ID64_REGEX.test(val)) {
    const num = BigInt(val);
    if (num < STEAM_ID64_BASE) {
      return { valid: false, normalizedId: val, error: 'Invalid SteamID64 range.' };
    }
    const diff = num - STEAM_ID64_BASE;
    const y = diff % 2n;
    const z = (diff - y) / 2n;
    const id32 = `STEAM_0:${y.toString()}:${z.toString()}`;
    return {
      valid: true,
      normalizedId: val,
      steamId64: val,
      steamId32: id32,
    };
  }

  return {
    valid: false,
    normalizedId: val,
    error: 'Invalid format. Enter a valid SteamID32 (STEAM_0:1:123456) or 17-digit SteamID64 (76561198…).',
  };
}

export function PunishmentCalculatorTab({ me }: { me?: MutinyMe }) {
  const [search, setSearch] = useState('');
  const [selectedRuleId, setSelectedRuleId] = useState<string>('rdm');
  const [priorWarnings, setPriorWarnings] = useState<number>(0);
  const [stackCount, setStackCount] = useState<number>(1);
  const [isLtap, setIsLtap] = useState<boolean>(false);

  // Target Player Steam Lookup & In-Game Name State
  const [steamInput, setSteamInput] = useState<string>('');
  const [playerName, setPlayerName] = useState<string>('');
  const [lookupLoading, setLookupLoading] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolvedPlayer, setResolvedPlayer] = useState<ResolvedSteamPlayer | null>(null);

  const steamValidation = useMemo(() => validateSteamInput(steamInput), [steamInput]);

  // Automatically fetch Steam profile data whenever a valid SteamID32 or SteamID64 is entered
  useEffect(() => {
    if (!steamValidation.valid) {
      setResolvedPlayer(null);
      setLookupLoading(false);
      return;
    }

    let cancelled = false;
    setLookupLoading(true);
    setLookupError(null);

    const timer = setTimeout(async () => {
      try {
        const data = await api('/mutiny/steam/lookup', {
          method: 'POST',
          body: JSON.stringify({ steam: steamInput.trim() }),
        });
        if (!cancelled) {
          setResolvedPlayer({
            steam_id64: data.steam_id64,
            steam_id32: data.steam_id32 || steamValidation.steamId32,
            persona_name: data.persona_name,
            avatar_url: data.avatar_url,
            profile_url: data.profile_url,
          });
          if (data.persona_name) {
            setPlayerName(prev => (prev.trim() ? prev : data.persona_name));
          }
          setLookupError(null);
        }
      } catch (err: any) {
        if (!cancelled) {
          setLookupError(err.message || 'Could not resolve Steam profile.');
          setResolvedPlayer(null);
        }
      } finally {
        if (!cancelled) {
          setLookupLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [steamInput, steamValidation.valid, steamValidation.steamId32]);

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
    setSteamInput('');
    setPlayerName('');
    setResolvedPlayer(null);
    setLookupError(null);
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

  const staffCanBan = Boolean(me?.mutiny_role ? me.mutiny_role.can_ban : false);
  const staffRankName = me?.mutiny_role?.name || me?.rank?.name || 'Trial Moderator';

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

    const cleanName = playerName.trim() || resolvedPlayer?.persona_name?.trim() || '<PlayerName>';
    const cleanSteamId =
      resolvedPlayer?.steam_id32 ||
      steamValidation.steamId32 ||
      resolvedPlayer?.steam_id64 ||
      steamValidation.steamId64 ||
      '<SteamID>';

    const stackSuffix = selectedRule.stackable && effectiveStack > 1 ? ` x${effectiveStack}` : '';
    const ltapSuffix = isLtap ? ' + LTAP' : '';
    const ruleLabel = `${selectedRule.shortName}${stackSuffix}${ltapSuffix}`;

    // Warning Description Format:
    // e.g. MRDM + LTAP | [2nd] [12h Jail] or RDM | [2nd] [30m Dmgban/Weapon Blacklist]
    const warnDescription = `${ruleLabel} | [${finalStep.label}] [${finalPunishmentText}]`;

    // Warning Command Format using Player Name:
    // !warn <PlayerName> <Points> <Rule> | [<Offence>] [<Punishment>]
    const warnCommand = `!warn ${cleanName} ${selectedRule.points} ${warnDescription}`;

    // Generate matching punishment action commands (!dmgban, !jail, !jailid, !mute, !gag, !cpban, Ban Reason)
    const actionCommands = generatePunishmentActionCommands({
      ruleId: selectedRule.id,
      ruleLabel,
      offenceLabel: finalStep.label,
      punishmentText: finalPunishmentText,
      playerName: cleanName,
      steamId: cleanSteamId,
      isLtap,
    });

    const isServerBan = actionCommands.some(a => a.id === 'ban_reason');

    return {
      effectiveStack,
      clampedLevel,
      finalLevel,
      rawStep,
      finalStep,
      isAutoEscalated,
      finalPunishmentText,
      requiresSlt,
      isServerBan,
      cleanName,
      cleanSteamId,
      warnCommand,
      warnDescription,
      actionCommands,
      suggestMassRule: selectedRule.stackable && effectiveStack >= 5 && selectedRule.massEquivalentId,
    };
  }, [selectedRule, priorWarnings, stackCount, isLtap, resolvedPlayer, playerName, steamValidation]);

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        {/* Clean Minimal Header */}
        <Group justify="space-between" align="center" wrap="wrap">
          <Box>
            <Text size="xl" fw={800} c="white" style={{ letterSpacing: '0.4px' }}>
              Punishment Calculator &amp; Command Generator
            </Text>
            <Text size="sm" c="dimmed">
              Auto-generates the exact <Text span ff="monospace" c="orange.3">!warn</Text>, punishment commands (<Text span ff="monospace" c="orange.3">!dmgban</Text>, <Text span ff="monospace" c="orange.3">!jail</Text>, <Text span ff="monospace" c="orange.3">!mute</Text>, <Text span ff="monospace" c="orange.3">!gag</Text>, <Text span ff="monospace" c="orange.3">!cpban</Text>), and ban format.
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

        {/* STEP 1: Player Lookup (SteamID Search) + In-Game Name for Command */}
        <Paper
          p="xl"
          radius="lg"
          style={{
            background: 'rgba(20, 22, 28, 0.75)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 18,
          }}
        >
          <Stack gap="md">
            <Group justify="space-between" align="center" wrap="wrap">
              <Group gap="xs">
                <LuGamepad2 size={18} color="#ff6826" />
                <Text fw={700} size="md" c="white">
                  1. Player Name &amp; SteamID Lookup
                </Text>
              </Group>
              <Group gap="xs">
                {lookupLoading && <Loader size="xs" color="orange" />}
                {steamInput.trim() && (
                  <Badge
                    color={steamValidation.valid ? 'teal' : 'red'}
                    variant="light"
                    radius="xl"
                  >
                    {steamValidation.valid ? 'SteamID Valid' : 'Invalid SteamID'}
                  </Badge>
                )}
              </Group>
            </Group>

            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
              <TextInput
                label="Player Name (Used in !warn, !dmgban, !jail, !mute, !gag)"
                placeholder="e.g. TTVRecod or Loader"
                value={playerName}
                onChange={e => setPlayerName(e.currentTarget.value)}
                rightSection={
                  playerName ? (
                    <ActionIcon
                      size="xs"
                      variant="subtle"
                      color="gray"
                      onClick={() => setPlayerName('')}
                      aria-label="Clear Player Name"
                    >
                      <LuX size={14} />
                    </ActionIcon>
                  ) : undefined
                }
                radius="xl"
                size="md"
              />

              <TextInput
                label="Search SteamID32 / SteamID64 (Auto-Fetches Profile & !jailid)"
                placeholder="STEAM_0:1:12345678 or 76561198…"
                value={steamInput}
                onChange={e => {
                  setSteamInput(e.currentTarget.value);
                  setLookupError(null);
                }}
                error={steamInput.trim() && !steamValidation.valid ? steamValidation.error : lookupError}
                rightSection={
                  lookupLoading ? (
                    <Loader size="xs" color="orange" />
                  ) : steamInput ? (
                    <ActionIcon
                      size="xs"
                      variant="subtle"
                      color="gray"
                      onClick={() => {
                        setSteamInput('');
                        setResolvedPlayer(null);
                        setLookupError(null);
                      }}
                      aria-label="Clear SteamID"
                    >
                      <LuX size={14} />
                    </ActionIcon>
                  ) : undefined
                }
                radius="xl"
                size="md"
              />
            </SimpleGrid>

            {/* Quick Sit Teleport / Utility Buttons for Target Player */}
            <Group gap="xs" wrap="wrap">
              <Text size="xs" c="dimmed" fw={600}>
                Quick Sit Actions:
              </Text>
              {[
                { label: '!bring', cmd: `!bring ${calc.cleanName}` },
                { label: '!goto', cmd: `!goto ${calc.cleanName}` },
                { label: '!return', cmd: `!return ${calc.cleanName}` },
                { label: '!freeze', cmd: `!freeze ${calc.cleanName}` },
                { label: '!spectate', cmd: `!spectate ${calc.cleanName}` },
                { label: '!jailtime', cmd: `!jailtime ${calc.cleanName}` },
              ].map(item => (
                <CopyButton key={item.label} value={item.cmd} timeout={1400}>
                  {({ copied, copy }) => (
                    <Button
                      size="compact-xs"
                      radius="xl"
                      variant={copied ? 'filled' : 'default'}
                      color={copied ? 'teal' : 'gray'}
                      leftSection={copied ? <LuCheck size={11} /> : <LuCopy size={11} />}
                      onClick={copy}
                    >
                      {copied ? `Copied ${item.label}` : item.label}
                    </Button>
                  )}
                </CopyButton>
              ))}
            </Group>

            {/* Resolved Steam Profile Card */}
            {resolvedPlayer && (
              <Paper
                p="md"
                style={{
                  borderRadius: 14,
                  background: 'rgba(20, 184, 166, 0.08)',
                  border: '1px solid rgba(20, 184, 166, 0.3)',
                }}
              >
                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                  <Group gap="md" wrap="nowrap">
                    <Avatar
                      src={resolvedPlayer.avatar_url || null}
                      alt={resolvedPlayer.persona_name || 'Steam Player'}
                      size={48}
                      radius="xl"
                      style={{ border: '2px solid #2dd4bf' }}
                    />
                    <Box>
                      <Group gap="xs" align="center">
                        <Text fw={700} size="md" c="white">
                          {resolvedPlayer.persona_name || 'Verified Steam Account'}
                        </Text>
                        <Badge color="teal" size="xs" radius="xl">
                          Steam Profile Found
                        </Badge>
                      </Group>
                      <Group gap="md" mt={2} wrap="wrap">
                        <Text size="xs" c="dimmed" ff="monospace">
                          SteamID64: <Text span c="gray.2">{resolvedPlayer.steam_id64}</Text>
                        </Text>
                        {resolvedPlayer.steam_id32 && (
                          <Text size="xs" c="dimmed" ff="monospace">
                            SteamID32: <Text span c="gray.2">{resolvedPlayer.steam_id32}</Text>
                          </Text>
                        )}
                      </Group>
                    </Box>
                  </Group>

                  <Group gap="xs">
                    {resolvedPlayer.persona_name && playerName !== resolvedPlayer.persona_name && (
                      <Button
                        size="xs"
                        radius="xl"
                        color="teal"
                        variant="light"
                        onClick={() => setPlayerName(resolvedPlayer.persona_name || '')}
                      >
                        Use Steam Name
                      </Button>
                    )}
                    <Anchor
                      href={resolvedPlayer.profile_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      underline="never"
                    >
                      <Button
                        size="xs"
                        radius="xl"
                        variant="default"
                        rightSection={<LuExternalLink size={13} />}
                      >
                        Open Steam Profile
                      </Button>
                    </Anchor>
                  </Group>
                </Group>
              </Paper>
            )}
          </Stack>
        </Paper>

        {/* STEP 2: Smooth Offence Picker */}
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
                2. Choose Rule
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
                    <Group justify="space-between" align="center" gap={4} wrap="nowrap">
                      <Text fw={700} size="sm" c={isSelected ? 'white' : 'gray.2'} truncate>
                        {rule.shortName}
                      </Text>
                      <Badge
                        size="xs"
                        radius="xl"
                        color={isSelected ? 'orange' : 'gray'}
                        variant="light"
                      >
                        {rule.points}pt
                      </Badge>
                    </Group>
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

        {/* STEP 3 & GENERATED OUTPUT SIDE BY SIDE */}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl" style={{ alignItems: 'stretch' }}>
          {/* Left Card: Offence Number, Stacking, LTAP */}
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

              {/* Offence Stacking */}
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
                  style={{
                    fontSize: 'clamp(1.45rem, 2.5vw, 2rem)',
                    lineHeight: 1.2,
                  }}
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
                  style={{
                    borderRadius: 12,
                    background: 'rgba(220, 38, 38, 0.22)',
                    border: '1px solid rgba(248, 113, 113, 0.5)',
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

              {/* Rank Ban Restriction Banner for T-Mod / Mod */}
              {calc.isServerBan && !staffCanBan && (
                <Paper
                  p="sm"
                  style={{
                    borderRadius: 12,
                    background: 'rgba(245, 158, 11, 0.16)',
                    border: '1px solid rgba(251, 191, 36, 0.45)',
                  }}
                >
                  <Group gap="xs" wrap="nowrap" align="flex-start">
                    <LuShieldAlert size={18} color="#fbbf24" style={{ flexShrink: 0, marginTop: 2 }} />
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
                style={{
                  borderRadius: 14,
                  background: 'rgba(0, 0, 0, 0.4)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                }}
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
                  style={{
                    borderRadius: 14,
                    background: 'rgba(255, 104, 38, 0.07)',
                    border: '1px solid rgba(255, 104, 38, 0.3)',
                  }}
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
                        style={{
                          borderRadius: 10,
                          background: 'rgba(0, 0, 0, 0.35)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                        }}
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
                              style={{ flex: 1 }}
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
                              <Text size="11px" c="dimmed" fw={600} style={{ whiteSpace: 'nowrap' }}>
                                {act.altLabel}:
                              </Text>
                              <TextInput
                                readOnly
                                size="xs"
                                style={{ flex: 1 }}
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

        {/* Trial Moderator Commands & Time System Reference Card */}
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
                  style={{
                    borderRadius: 12,
                    background: 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid rgba(255, 255, 255, 0.06)',
                  }}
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
      </Stack>
    </Container>
  );
}
