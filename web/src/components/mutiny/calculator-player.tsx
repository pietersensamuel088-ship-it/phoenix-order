import React, { useEffect, useState } from 'react';
import { ActionIcon, Anchor, Avatar, Badge, Box, Button, CopyButton, Group, Loader, Paper, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { LuCheck, LuClock, LuCopy, LuDatabase, LuExternalLink, LuGamepad2, LuSearch, LuStar, LuX } from 'react-icons/lu';
import { logMutinyCommandCopy } from './shared';
import '../../styles/mutiny.css';
import type { CalculatorCtx } from './calculator-core';
import { api } from '../../lib/api';

export function PlayerLookupCard({ steamInput, setSteamInput, playerName, setPlayerName, lookupLoading, lookupError, setLookupError, resolvedPlayer, setResolvedPlayer, steamValidation, calc }: Pick<CalculatorCtx, 'steamInput' | 'setSteamInput' | 'playerName' | 'setPlayerName' | 'lookupLoading' | 'lookupError' | 'setLookupError' | 'resolvedPlayer' | 'setResolvedPlayer' | 'steamValidation' | 'calc'>) {
  const [dbSuggestions, setDbSuggestions] = useState<any[]>([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [activePlayerDbRecord, setActivePlayerDbRecord] = useState<any | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    if (!playerName || playerName.trim().length < 2) {
      setDbSuggestions([]);
      setActivePlayerDbRecord(null);
      return;
    }
    const timer = setTimeout(async () => {
      setDbLoading(true);
      try {
        const matches = await api(`/player-db/search?q=${encodeURIComponent(playerName.trim())}&limit=5`);
        setDbSuggestions(matches || []);
        const exact = (matches || []).find((m: any) => m.name.toLowerCase() === playerName.trim().toLowerCase());
        setActivePlayerDbRecord(exact || null);
      } catch {
        // silent fallback if unauthorized or offline
      } finally {
        setDbLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [playerName]);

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
            <Box style={{ position: 'relative' }}>
              <TextInput
                label="Player Name (Used in !warn, !dmgban, !jail, !mute, !gag)"
                placeholder="e.g. TTVRecod or Loader"
                value={playerName}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                onChange={e => {
                  setPlayerName(e.currentTarget.value);
                  setShowSuggestions(true);
                }}
                rightSection={
                  dbLoading ? (
                    <Loader size="xs" color="orange" />
                  ) : playerName ? (
                    <ActionIcon
                      size="xs"
                      variant="subtle"
                      color="gray"
                      onClick={() => {
                        setPlayerName('');
                        setActivePlayerDbRecord(null);
                      }}
                      aria-label="Clear Player Name"
                    >
                      <LuX size={14} />
                    </ActionIcon>
                  ) : undefined
                }
                radius="xl"
                size="md"
              />

              {/* Player Database Suggestions Dropdown */}
              {showSuggestions && dbSuggestions.length > 0 && (
                <Paper
                  p="xs"
                  radius="md"
                  withBorder
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 100,
                    backgroundColor: '#1b1716',
                    marginTop: 4,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                  }}
                >
                  <Text fz={10} c="dimmed" fw={600} mb={4} px={6} tt="uppercase">
                    Observed in Console Logs (Player DB)
                  </Text>
                  <Stack gap={2}>
                    {dbSuggestions.map(match => (
                      <Paper
                        key={match.id}
                        p={6}
                        radius="xs"
                        style={{ cursor: 'pointer', backgroundColor: 'transparent' }}
                        className="hover-bg"
                        onClick={() => {
                          setPlayerName(match.name);
                          setActivePlayerDbRecord(match);
                          setShowSuggestions(false);
                          if (match.steam_id64 && !steamInput) {
                            setSteamInput(match.steam_id64);
                          }
                        }}
                      >
                        <Group justify="space-between" align="center">
                          <Group gap="xs">
                            <Text fw={600} fz="xs" c="#f4e9e2">
                              {match.name}
                            </Text>
                            {match.is_watchlisted && (
                              <Badge size="xs" color="yellow" variant="filled">
                                Watchlist
                              </Badge>
                            )}
                            {match.last_job && (
                              <Badge size="xs" color="cyan" variant="light">
                                {match.last_job}
                              </Badge>
                            )}
                          </Group>
                          <Text fz={10} c="dimmed">
                            {match.join_count} joins • {match.kill_count} kills
                          </Text>
                        </Group>
                      </Paper>
                    ))}
                  </Stack>
                </Paper>
              )}

              {/* Player Database Badge if active record found */}
              {activePlayerDbRecord && (
                <Group gap="xs" mt={6} align="center">
                  <Badge size="xs" color="teal" variant="light" leftSection={<LuDatabase size={11} />}>
                    Tracked Player: {activePlayerDbRecord.join_count} joins • {activePlayerDbRecord.kill_count} kills
                  </Badge>
                  {activePlayerDbRecord.is_watchlisted && (
                    <Badge size="xs" color="yellow" variant="filled" leftSection={<LuStar size={11} />}>
                      Watchlisted
                    </Badge>
                  )}
                  <Anchor
                    href={`/command-center/player-database`}
                    target="_blank"
                    size="xs"
                    c="ember"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    View Dossier <LuExternalLink size={11} />
                  </Anchor>
                </Group>
              )}
            </Box>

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
