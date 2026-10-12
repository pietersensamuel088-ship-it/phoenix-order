import { ActionIcon, Anchor, Avatar, Badge, Box, Button, CopyButton, Group, Loader, Paper, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { LuCheck, LuClock, LuCopy, LuExternalLink, LuGamepad2, LuSearch, LuX } from 'react-icons/lu';
import { logMutinyCommandCopy } from './shared';
import '../../styles/mutiny.css';
import type { CalculatorCtx } from './calculator-core';

export function PlayerLookupCard({ steamInput, setSteamInput, playerName, setPlayerName, lookupLoading, lookupError, setLookupError, resolvedPlayer, setResolvedPlayer, steamValidation, calc }: Pick<CalculatorCtx, 'steamInput' | 'setSteamInput' | 'playerName' | 'setPlayerName' | 'lookupLoading' | 'lookupError' | 'setLookupError' | 'resolvedPlayer' | 'setResolvedPlayer' | 'steamValidation' | 'calc'>) {
  return (
    <>
      {/* STEP 1: Player Lookup (SteamID Search) + In-Game Name for Command */}
      <Paper
        p="xl"
        radius="lg"
        className="punishment-calculator-1"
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
                    onClick={() => {
                      copy();
                      logMutinyCommandCopy(item.cmd, `Quick Sit Action (${item.label})`, {
                        target_name: calc.cleanName,
                        target_steam: calc.cleanSteamId,
                        page: '/mutiny/calculator',
                      });
                    }}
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
              className="punishment-calculator-2"
            >
              <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                <Group gap="md" wrap="nowrap">
                  <Avatar
                    src={resolvedPlayer.avatar_url || null}
                    alt={resolvedPlayer.persona_name || 'Steam Player'}
                    size={48}
                    radius="xl"
                    className="u-border-2px-solid-2dd4bf"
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
    </>
  );
}

export function OffencePicker({ search, setSearch, selectedRule, handleSelectRule, filteredRules, queuedOffences }: Pick<CalculatorCtx, 'search' | 'setSearch' | 'selectedRule' | 'handleSelectRule' | 'filteredRules' | 'queuedOffences'>) {
  return (
    <>
      {/* STEP 2: Smooth Offence Picker */}
      <Paper
        p="xl"
        radius="lg"
        className="punishment-calculator-1"
      >
        <Stack gap="lg">
          <Group justify="space-between" align="center" wrap="wrap" gap="sm">
            <Group gap="xs">
              <Text fw={700} size="md" c="white">
                2. Choose Rule
              </Text>
              {queuedOffences.length > 0 && (
                <Badge color="teal" variant="light" radius="xl" size="sm">
                  Multi-Warn Mode ({queuedOffences.length} locked + selecting next)
                </Badge>
              )}
            </Group>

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
              const queuedEntry = queuedOffences.find(q => q.rule.id === rule.id);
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
                      : queuedEntry
                        ? 'linear-gradient(135deg, rgba(20, 184, 166, 0.18), rgba(15, 118, 110, 0.08))'
                        : 'rgba(255, 255, 255, 0.03)',
                    border: isSelected
                      ? '1.5px solid #ff6826'
                      : queuedEntry
                        ? '1.5px solid #2dd4bf'
                        : '1px solid rgba(255, 255, 255, 0.07)',
                    boxShadow: isSelected
                      ? '0 8px 24px rgba(255, 104, 38, 0.18)'
                      : 'none',
                  }}
                >
                  <Group justify="space-between" align="center" gap={4} wrap="nowrap">
                    <Text fw={700} size="sm" c={isSelected || queuedEntry ? 'white' : 'gray.2'} truncate>
                      {rule.shortName}
                    </Text>
                    <Badge
                      size="xs"
                      radius="xl"
                      color={queuedEntry ? 'teal' : isSelected ? 'orange' : 'gray'}
                      variant={queuedEntry ? 'filled' : 'light'}
                    >
                      {queuedEntry ? 'In Sit' : `${rule.points}pt`}
                    </Badge>
                  </Group>
                  <Group gap={5} mt={6} align="center">
                    <LuClock size={11} color={isSelected ? '#ff985e' : queuedEntry ? '#5eead4' : '#73767d'} />
                    <Text size="xs" c={isSelected ? 'orange.2' : queuedEntry ? 'teal.2' : 'dimmed'}>
                      {rule.expires}
                    </Text>
                  </Group>
                </Box>
              );
            })}
          </SimpleGrid>
        </Stack>
      </Paper>
    </>
  );
}
