import React, { useState } from 'react';
import {
  ActionIcon, Anchor, Avatar, Badge, Box, Button, Card, Code, Container,
  CopyButton, Divider, Group, Paper, SimpleGrid, Stack, Text, TextInput, Tooltip,
} from '@mantine/core';
import {
  LuCheck, LuCopy, LuExternalLink, LuGamepad2, LuRefreshCw, LuShieldCheck,
  LuSparkles, LuUserCheck,
} from 'react-icons/lu';
import { FaDiscord } from 'react-icons/fa6';
import { MutinyMe } from './shared';
import { api } from '../api';
import { notify } from '../ui';
import { BRAND_GRADIENT } from '../theme';
import { Eyebrow } from '../components';

export function DetailsTab({ me, onReload }: { me: MutinyMe; onReload: () => void }) {
  const [steamInput, setSteamInput] = useState('');
  const [busy, setBusy] = useState(false);

  const linkSteam = async () => {
    if (!steamInput.trim()) return;
    setBusy(true);
    try {
      await api('/member/steam', {
        method: 'PUT',
        body: JSON.stringify({ steam: steamInput.trim() }),
      });
      notify.success('Steam profile linked successfully!');
      setSteamInput('');
      onReload();
    } catch (e: any) {
      notify.error(e.message || 'Failed to resolve Steam account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container size="xl" py="lg">
      <Stack gap="xl">
        <Box>
          <Eyebrow>Staff Identity & Integrations</Eyebrow>
          <Text fw={700} size="xl" mt={4}>My Profile & Verification</Text>
          <Text size="sm" c="dimmed">
            Your identity details synchronized across the Discord authentication system and the Steam API.
          </Text>
        </Box>

        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
          {/* Discord Integration Card */}
          <Paper
            p="xl"
            radius="md"
            style={{
              background: 'linear-gradient(145deg, rgba(24, 21, 26, 0.95), rgba(15, 16, 20, 0.95))',
              border: '1px solid rgba(88, 101, 242, 0.3)',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.4)',
            }}
          >
            <Stack gap="lg">
              <Group justify="space-between" align="center">
                <Group gap="xs">
                  <FaDiscord size={24} color="#5865F2" />
                  <Text fw={700} size="lg">Discord Account</Text>
                </Group>
                <Badge color="indigo" variant="light" size="sm">OAuth2 Verified</Badge>
              </Group>

              <Group gap="md" align="center">
                <Avatar
                  src={me.discord.avatar_url || null}
                  alt={me.discord.display_name}
                  size={84}
                  radius="xl"
                  style={{ border: '3px solid #5865F2', boxShadow: '0 0 16px rgba(88, 101, 242, 0.3)' }}
                />
                <Box miw={0} style={{ flex: 1 }}>
                  <Text fw={700} size="xl" truncate>{me.discord.display_name}</Text>
                  {me.discord.username && (
                    <Text size="sm" c="dimmed">@{me.discord.username}</Text>
                  )}
                  <Group gap={6} mt={6}>
                    <Badge color="green" size="xs" variant="dot">Staff Role Active</Badge>
                    {me.rank?.name && (
                      <Badge color="orange" size="xs" variant="filled">{me.rank.name}</Badge>
                    )}
                  </Group>
                </Box>
              </Group>

              <Divider color="rgba(255, 255, 255, 0.08)" />

              <Stack gap="sm">
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Discord User ID</Text>
                  <Group gap="xs" mt={4} wrap="nowrap">
                    <Code style={{ fontSize: 14, padding: '6px 10px', flex: 1 }}>{me.discord.id}</Code>
                    <CopyButton value={me.discord.id}>
                      {({ copied, copy }) => (
                        <ActionIcon color={copied ? 'teal' : 'gray'} variant="light" onClick={copy} size="lg">
                          {copied ? <LuCheck size={18} /> : <LuCopy size={18} />}
                        </ActionIcon>
                      )}
                    </CopyButton>
                  </Group>
                </Box>

                {me.discord.joined_at && (
                  <Box>
                    <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Server Joined</Text>
                    <Text size="sm" mt={2}>
                      {new Date(me.discord.joined_at).toLocaleDateString(undefined, { dateStyle: 'long' })}
                    </Text>
                  </Box>
                )}

                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Clearance Level</Text>
                  <Text size="sm" mt={2}>
                    {me.rank ? `${me.rank.name} (Authority Position: ${me.rank.position})` : 'Mutiny Staff Authorization'}
                  </Text>
                </Box>
              </Stack>
            </Stack>
          </Paper>

          {/* Steam Integration Card */}
          <Paper
            p="xl"
            radius="md"
            style={{
              background: 'linear-gradient(145deg, rgba(24, 21, 26, 0.95), rgba(15, 16, 20, 0.95))',
              border: me.steam ? '1px solid rgba(102, 192, 244, 0.3)' : '1px solid rgba(255, 142, 82, 0.25)',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.4)',
            }}
          >
            <Stack gap="lg">
              <Group justify="space-between" align="center">
                <Group gap="xs">
                  <LuGamepad2 size={24} color="#66c0f4" />
                  <Text fw={700} size="lg">Steam Profile</Text>
                </Group>
                <Badge color={me.steam ? 'cyan' : 'yellow'} variant="light" size="sm">
                  {me.steam ? 'Steam API Linked' : 'Not Connected'}
                </Badge>
              </Group>

              {me.steam ? (
                <>
                  <Group gap="md" align="center">
                    <Avatar
                      src={me.steam.avatar_url || null}
                      alt={me.steam.persona_name || 'Steam Avatar'}
                      size={84}
                      radius="md"
                      style={{ border: '3px solid #66c0f4', boxShadow: '0 0 16px rgba(102, 192, 244, 0.3)' }}
                    />
                    <Box miw={0} style={{ flex: 1 }}>
                      <Text fw={700} size="xl" truncate>{me.steam.persona_name || 'Steam User'}</Text>
                      <Text size="sm" c="dimmed">Verified In-Game Profile</Text>
                      <Anchor
                        href={me.steam.profile_url}
                        target="_blank"
                        rel="noreferrer"
                        size="xs"
                        c="blue"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4 }}
                      >
                        Open Community Profile <LuExternalLink size={12} />
                      </Anchor>
                    </Box>
                  </Group>

                  <Divider color="rgba(255, 255, 255, 0.08)" />

                  <Stack gap="sm">
                    <Box>
                      <Text size="xs" c="dimmed" tt="uppercase" fw={600}>SteamID64 (Decimal)</Text>
                      <Group gap="xs" mt={4} wrap="nowrap">
                        <Code style={{ fontSize: 14, padding: '6px 10px', flex: 1 }}>{me.steam.steam_id64}</Code>
                        <CopyButton value={me.steam.steam_id64}>
                          {({ copied, copy }) => (
                            <ActionIcon color={copied ? 'teal' : 'gray'} variant="light" onClick={copy} size="lg">
                              {copied ? <LuCheck size={18} /> : <LuCopy size={18} />}
                            </ActionIcon>
                          )}
                        </CopyButton>
                      </Group>
                    </Box>

                    <Box>
                      <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Status & In-Game Recognition</Text>
                      <Text size="sm" mt={2} c="green">
                        ✓ In-game commands and logs map automatically to this SteamID64.
                      </Text>
                    </Box>
                  </Stack>
                </>
              ) : (
                <Stack gap="md">
                  <Box p="md" style={{ background: 'rgba(255, 142, 82, 0.08)', borderRadius: 8, border: '1px solid rgba(255, 142, 82, 0.2)' }}>
                    <Text fw={600} size="sm" c="orange">No Steam Account Linked Yet</Text>
                    <Text size="xs" c="dimmed" mt={4}>
                      Connecting your Steam profile enables server commands to identify you and logs in-game staff actions accurately.
                    </Text>
                  </Box>

                  <Box>
                    <Text size="sm" fw={600} mb={6}>Link your 17-digit SteamID64 or Profile Link</Text>
                    <Group gap="xs">
                      <TextInput
                        placeholder="e.g. 76561198000000000 or steamcommunity.com/id/name"
                        value={steamInput}
                        onChange={e => setSteamInput(e.currentTarget.value)}
                        style={{ flex: 1 }}
                      />
                      <Button
                        variant="gradient"
                        gradient={BRAND_GRADIENT}
                        loading={busy}
                        onClick={linkSteam}
                      >
                        Link Steam
                      </Button>
                    </Group>
                  </Box>
                </Stack>
              )}
            </Stack>
          </Paper>
        </SimpleGrid>
      </Stack>
    </Container>
  );
}
