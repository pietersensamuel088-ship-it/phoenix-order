import React, { useState } from 'react';
import {
  ActionIcon, Anchor, Avatar, Badge, Box, Button, Code, Container,
  CopyButton, Divider, Group, Paper, SimpleGrid, Stack, Text, TextInput,
} from '@mantine/core';
import {
  LuCheck, LuCopy, LuExternalLink, LuGamepad2, LuLock, LuShieldCheck,
} from 'react-icons/lu';
import { FaDiscord } from 'react-icons/fa6';
import { MUTINY_STAFF_HIERARCHY, MutinyMe } from './shared';
import { api } from '../lib/api';
import { notify } from '../app/ui';
import { BRAND_GRADIENT } from '../app/theme';
import { Eyebrow } from '../components/common/blocks';

export function DetailsTab({ me, onReload }: { me: MutinyMe; onReload: () => void }) {
  const [steamInput, setSteamInput] = useState('');
  const [busy, setBusy] = useState(false);

  const staffTier = me.mutiny_role;
  const canBan = staffTier ? staffTier.can_ban : true;
  const canTrain = staffTier ? staffTier.can_train : true;
  const userDiscordRoleIds = new Set(me.discord.roles || []);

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
          <Eyebrow>Staff Identity &amp; Integrations</Eyebrow>
          <Text fw={700} size="xl" mt={4}>My Profile &amp; Discord Role Sync</Text>
          <Text size="sm" c="dimmed">
            Your Discord staff roles, rank clearance, and Steam identity synchronized automatically with the Mutiny bot and website.
          </Text>
        </Box>

        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
          {/* Discord Integration Card */}
          <Paper
            p="xl"
            radius="lg"
            style={{
              background: 'linear-gradient(145deg, rgba(24, 21, 26, 0.95), rgba(15, 16, 20, 0.95))',
              border: '1px solid rgba(88, 101, 242, 0.3)',
              borderRadius: 18,
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.4)',
            }}
          >
            <Stack gap="lg">
              <Group justify="space-between" align="center">
                <Group gap="xs">
                  <FaDiscord size={24} color="#5865F2" />
                  <Text fw={700} size="lg">Discord Account &amp; Roles</Text>
                </Group>
                <Badge color="indigo" variant="light" size="sm" radius="xl">
                  Bot &amp; OAuth2 Synced
                </Badge>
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
                  <Group gap={6} mt={6} wrap="wrap">
                    <Badge color="green" size="xs" variant="dot">Staff Synced</Badge>
                    {staffTier ? (
                      <Badge color={staffTier.color} size="xs" variant="filled">
                        {staffTier.name} ({staffTier.short})
                      </Badge>
                    ) : me.rank?.name ? (
                      <Badge color="orange" size="xs" variant="filled">{me.rank.name}</Badge>
                    ) : null}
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

                {/* Synced Mutiny Staff Roles */}
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase" fw={600} mb={6}>
                    Synced Discord Staff Roles
                  </Text>
                  {me.mutiny_roles && me.mutiny_roles.length > 0 ? (
                    <Group gap="xs">
                      {me.mutiny_roles.map(r => (
                        <Badge key={r.role_id} color={r.color} variant="light" radius="xl" size="md">
                          {r.name} ({r.short})
                        </Badge>
                      ))}
                    </Group>
                  ) : me.discord.role_badges && me.discord.role_badges.length > 0 ? (
                    <Group gap="xs">
                      {me.discord.role_badges.map(b => (
                        <Badge key={b.id} color="orange" variant="light" radius="xl" size="md">
                          {b.name}
                        </Badge>
                      ))}
                    </Group>
                  ) : (
                    <Text size="sm" c="dimmed">
                      {me.rank?.name || 'Authorized Staff Member'}
                    </Text>
                  )}
                </Box>

                {/* Clearance Capabilities */}
                <Box>
                  <Text size="xs" c="dimmed" tt="uppercase" fw={600} mb={6}>
                    Rank Clearance &amp; Capabilities
                  </Text>
                  <SimpleGrid cols={1} spacing={6}>
                    <Group justify="space-between" px="sm" py={6} style={{ borderRadius: 10, background: 'rgba(255,255,255,0.03)' }}>
                      <Text size="xs" fw={600} c="white">Warnings, Jails, Dmgbans, Mutes &amp; Gags</Text>
                      <Badge color="teal" variant="light" size="xs" radius="xl" leftSection={<LuShieldCheck size={11} />}>
                        Allowed (T-Mod+)
                      </Badge>
                    </Group>
                    <Group justify="space-between" px="sm" py={6} style={{ borderRadius: 10, background: 'rgba(255,255,255,0.03)' }}>
                      <Text size="xs" fw={600} c="white">Server Bans (Executing Bans)</Text>
                      {canBan ? (
                        <Badge color="teal" variant="light" size="xs" radius="xl" leftSection={<LuShieldCheck size={11} />}>
                          Allowed (S-Mod+)
                        </Badge>
                      ) : (
                        <Badge color="red" variant="light" size="xs" radius="xl" leftSection={<LuLock size={11} />}>
                          Locked — Requires S-Mod+
                        </Badge>
                      )}
                    </Group>
                    <Group justify="space-between" px="sm" py={6} style={{ borderRadius: 10, background: 'rgba(255,255,255,0.03)' }}>
                      <Text size="xs" fw={600} c="white">Staff Training &amp; Onboarding</Text>
                      {canTrain ? (
                        <Badge color="teal" variant="light" size="xs" radius="xl" leftSection={<LuShieldCheck size={11} />}>
                          Allowed (S-Mod+)
                        </Badge>
                      ) : (
                        <Badge color="red" variant="light" size="xs" radius="xl" leftSection={<LuLock size={11} />}>
                          Locked — Requires S-Mod+
                        </Badge>
                      )}
                    </Group>
                  </SimpleGrid>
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

        {/* Synced Discord Staff Role Hierarchy */}
        <Paper
          p="xl"
          radius="lg"
          style={{
            background: 'linear-gradient(145deg, rgba(22, 20, 26, 0.9), rgba(14, 15, 20, 0.95))',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 18,
          }}
        >
          <Stack gap="md">
            <Group justify="space-between" align="center" wrap="wrap">
              <Box>
                <Text fw={700} size="lg" c="white">
                  Mutiny Discord Staff Role Hierarchy &amp; Clearance
                </Text>
                <Text size="xs" c="dimmed">
                  The Discord bot and website automatically synchronize these 6 Discord Role IDs and apply rank permissions.
                </Text>
              </Box>
              <Badge color="indigo" variant="light" radius="xl">
                6 Active Staff Roles
              </Badge>
            </Group>

            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
              {MUTINY_STAFF_HIERARCHY.map(tier => {
                const isHeld =
                  userDiscordRoleIds.has(tier.role_id) ||
                  me.mutiny_role?.role_id === tier.role_id;
                return (
                  <Box
                    key={tier.role_id}
                    p="md"
                    style={{
                      borderRadius: 14,
                      background: isHeld
                        ? 'rgba(255, 104, 38, 0.14)'
                        : 'rgba(255, 255, 255, 0.025)',
                      border: isHeld
                        ? '1.5px solid rgba(255, 104, 38, 0.6)'
                        : '1px solid rgba(255, 255, 255, 0.07)',
                    }}
                  >
                    <Stack gap={8}>
                      <Group justify="space-between" align="center">
                        <Group gap={6}>
                          <Badge color={tier.color} variant="filled" size="sm" radius="xl">
                            {tier.short}
                          </Badge>
                          <Text fw={700} size="sm" c="white">
                            {tier.name}
                          </Text>
                        </Group>
                        {isHeld && (
                          <Badge color="green" variant="light" size="xs" radius="xl">
                            Your Role
                          </Badge>
                        )}
                      </Group>

                      <Code style={{ fontSize: 11, background: 'rgba(0,0,0,0.35)' }}>
                        Role ID: {tier.role_id}
                      </Code>

                      <Group gap={6}>
                        <Badge
                          color={tier.can_ban ? 'teal' : 'gray'}
                          variant="light"
                          size="xs"
                          radius="xl"
                        >
                          {tier.can_ban ? '✓ Can Ban' : '✗ Cannot Ban'}
                        </Badge>
                        <Badge
                          color={tier.can_train ? 'teal' : 'gray'}
                          variant="light"
                          size="xs"
                          radius="xl"
                        >
                          {tier.can_train ? '✓ Can Train' : '✗ No Training Access'}
                        </Badge>
                      </Group>
                    </Stack>
                  </Box>
                );
              })}
            </SimpleGrid>
          </Stack>
        </Paper>
      </Stack>
    </Container>
  );
}
