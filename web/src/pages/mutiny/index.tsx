import React, { useEffect, useState } from 'react';
import {
  Anchor, AppShell, Avatar, Badge, Box, Burger, Button, Center,
  Divider, Group, Loader, NavLink, Paper, ScrollArea, Stack, Text, ThemeIcon, Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  LuArrowLeft, LuLock, LuLogOut, LuShieldAlert, LuShieldCheck,
} from 'react-icons/lu';
import { api, isUnauthorized } from '../../lib/api';
import { navigate } from '../../app/router';
import { startDiscordLogin } from '../../lib/session';
import { BRAND_GRADIENT } from '../../app/theme';
import {
  logMutinyCommandCopy, logMutinyStaffEntry, MUTINY_NAV_ITEMS, MUTINY_PATH, MutinyMe, MutinyNavItem,
} from '../../components/mutiny/shared';
import { WelcomeTab } from '../../components/mutiny/welcome';
import { SitCreditsTab } from '../../components/mutiny/sit-credits';
import { DetailsTab } from '../../components/mutiny/details';
import { PunishmentCalculatorTab } from '../../components/mutiny/punishment-calculator';
import { StaffHandbookTab } from '../../components/mutiny/staff-handbook';
import { ServerRulesTab } from '../../components/mutiny/server-rules';
import { StaffTrainingTab } from '../../components/mutiny/staff-training';
import { PlayerDbPage } from '../player-db';
import { BaseChecklistsPage } from '../base-checklists';
import { GangMegabaseTemplatesPage } from '../gang-megabase-templates';
import { StaffAiTab } from '../../components/mutiny/staff-ai';
import '../../styles/mutiny.css';

const SAVED_PROFILE_KEY = 'mutiny_saved_profile_v1';
const REMEMBER_LOGIN_KEY = 'mutiny_remember_login_v1';
const AUTO_REAUTH_ATTEMPT_KEY = 'mutiny_auto_reauth_ts';

function readSavedProfile(): MutinyMe | null {
  try {
    const raw = localStorage.getItem(SAVED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.discord?.id ? (parsed as MutinyMe) : null;
  } catch {
    return null;
  }
}

function writeSavedProfile(profile: MutinyMe | null) {
  try {
    if (profile) {
      localStorage.setItem(SAVED_PROFILE_KEY, JSON.stringify(profile));
      localStorage.setItem(REMEMBER_LOGIN_KEY, '1');
    } else {
      localStorage.removeItem(SAVED_PROFILE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function AccessDenied({ error }: { error?: string }) {
  const [busy, setBusy] = useState(false);
  const reauth = async () => {
    setBusy(true);
    await startDiscordLogin('/mutiny');
    setBusy(false);
  };

  return (
    <Center mih="100vh" p="md" className="u-background-090a0d">
      <Stack align="center" gap="md" maw={520} ta="center">
        <Box
          p="lg"
          className="index-1"
        >
          <LuShieldAlert size={64} color="#ff442b" />
        </Box>

        <Title order={1} tt="uppercase" className="u-letter-spacing-1px">
          Mutiny Staff Hub
        </Title>
        <Badge color="red" variant="filled" size="lg">Restricted Access</Badge>

        <Text c="dimmed" className="u-line-height-1-6">
          {error || 'This section is strictly for authorized Mutiny staff members. Access is restricted and requires a Mutiny Staff Discord role (Trial Moderator or above).'}
        </Text>

        <Group justify="center" gap="sm" mt="md">
          <Button
            variant="gradient"
            gradient={BRAND_GRADIENT}
            loading={busy}
            onClick={reauth}
          >
            Authenticate with Discord
          </Button>
          <Button component="a" href="/" variant="default">
            Return to Homepage
          </Button>
        </Group>

        <Text size="xs" c="dimmed" mt="xs">
          If you were just given your staff role on Discord, click &ldquo;Authenticate with Discord&rdquo; to sync your roles immediately.
        </Text>
      </Stack>
    </Center>
  );
}

function RankRestrictedView({
  item,
  currentRankName,
  onReturnHome,
}: {
  item: MutinyNavItem;
  currentRankName: string;
  onReturnHome: () => void;
}) {
  return (
    <Center mih="65vh" p="md">
      <Paper
        p="xl"
        maw={520}
        ta="center"
        className="index-2"
      >
        <Stack align="center" gap="md">
          <ThemeIcon color="red" variant="light" size={60} radius="xl">
            <LuLock size={28} />
          </ThemeIcon>
          <Badge color="red" variant="light" radius="xl" size="md">
            Requires {item.minRankLabel || 'Higher Clearance'}
          </Badge>
          <Title order={3} c="white">
            {item.label} Restricted
          </Title>
          <Text size="sm" c="dimmed">
            Your current synced rank is <strong>{currentRankName}</strong>. Only <strong>Senior Moderator (S-Mod) and above</strong> have clearance to access {item.label}.
          </Text>
          <Button radius="xl" variant="default" onClick={onReturnHome} mt="xs">
            Back to Welcome
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}

export function MutinyStaffHub({ path }: { path: string }) {
  const [opened, { toggle, close }] = useDisclosure(false);
  const [me, setMe] = useState<MutinyMe | null>(() => readSavedProfile());
  const [loading, setLoading] = useState<boolean>(() => !readSavedProfile());
  const [error, setError] = useState<string | null>(null);

  const slug = path.replace(/^\/mutiny\/?/, '') || 'welcome';
  const activeItem = MUTINY_NAV_ITEMS.find(item => item.slug === slug) || MUTINY_NAV_ITEMS[0];

  const loadData = () => {
    if (!me) setLoading(true);
    api('/mutiny/me')
      .then(res => {
        setMe(res);
        writeSavedProfile(res);
        setError(null);
        logMutinyStaffEntry(location.pathname);
      })
      .catch(e => {
        // If the browser cookie ever expired/cleared and the user previously logged in, silently re-authenticate once
        if (isUnauthorized(e)) {
          try {
            const remembered = localStorage.getItem(REMEMBER_LOGIN_KEY) === '1';
            const lastAttempt = Number(sessionStorage.getItem(AUTO_REAUTH_ATTEMPT_KEY) || 0);
            if (remembered && Date.now() - lastAttempt > 60_000) {
              sessionStorage.setItem(AUTO_REAUTH_ATTEMPT_KEY, String(Date.now()));
              startDiscordLogin(location.pathname, true);
              return;
            }
          } catch {
            // Ignore storage errors
          }
        }
        writeSavedProfile(null);
        setError(e.message || 'Access denied');
        setMe(null);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleNav = (targetSlug: string) => {
    navigate(`${MUTINY_PATH}/${targetSlug}`);
    close();
  };

  const handleLogout = async () => {
    try {
      localStorage.removeItem(SAVED_PROFILE_KEY);
      localStorage.removeItem(REMEMBER_LOGIN_KEY);
    } catch {
      // Ignore
    }
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    location.href = '/';
  };

  if (loading) {
    return (
      <Center mih="100vh" className="u-background-090a0d">
        <Stack align="center" gap="sm">
          <Loader color="orange" size="lg" />
          <Text size="sm" c="dimmed">Authenticating Mutiny Staff Clearance…</Text>
        </Stack>
      </Center>
    );
  }

  if (error || !me) {
    return <AccessDenied error={error || undefined} />;
  }

  const staffLevel = me.mutiny_role?.level || 1;
  const staffRankName = me.mutiny_role?.name || me.rank?.name || 'Trial Moderator';
  const isCurrentTabLocked = Boolean(activeItem.minLevel && staffLevel < activeItem.minLevel);

  return (
    <AppShell
      header={{ height: 64 }}
      navbar={{ width: 270, breakpoint: 'md', collapsed: { mobile: !opened } }}
      padding="md"
      styles={{
        main: {
          background: '#090a0d',
          minHeight: '100vh',
        },
      }}
    >
      {/* Top Header */}
      <AppShell.Header
        p="md"
        className="index-3"
      >
        <Group justify="space-between" h="100%">
          <Group gap="sm">
            <Burger opened={opened} onClick={toggle} hiddenFrom="md" size="sm" />
            <Anchor href="/" underline="never">
              <Group gap={6}>
                <Text fw={800} size="lg" tt="uppercase" className="index-4">
                  MUTINY <Text span inherit c="ember">STAFF</Text>
                </Text>
                <Badge color="orange" variant="light" size="xs" radius="xl">
                  {me.mutiny_role?.short || 'HUB'}
                </Badge>
              </Group>
            </Anchor>
          </Group>

          <Group gap="sm">
            <Group gap="xs" visibleFrom="xs">
              <Avatar
                src={me.discord.avatar_url || null}
                alt={me.discord.display_name}
                size={34}
                radius="xl"
                className="u-border-2px-solid-ff6826"
              />
              <Box>
                <Text size="xs" fw={700} truncate maw={140}>{me.discord.display_name}</Text>
                <Text size="10px" c="orange.3" fw={600}>{staffRankName}</Text>
              </Box>
            </Group>
            <Button
              component="a"
              href="/"
              variant="default"
              size="xs"
              radius="xl"
              leftSection={<LuArrowLeft size={14} />}
            >
              Public Site
            </Button>
          </Group>
        </Group>
      </AppShell.Header>

      {/* Navigation Sidebar */}
      <AppShell.Navbar
        p="md"
        className="index-5"
      >
        <AppShell.Section grow component={ScrollArea}>
          <Stack gap={6} mt="xs">
            {MUTINY_NAV_ITEMS.map(item => {
              const locked = Boolean(item.minLevel && staffLevel < item.minLevel);
              return (
                <NavLink
                  key={item.slug}
                  label={item.label}
                  leftSection={item.icon}
                  rightSection={
                    locked ? (
                      <Badge size="xs" color="gray" variant="outline" radius="xl" leftSection={<LuLock size={10} />}>
                        {item.minRankLabel}
                      </Badge>
                    ) : item.minRankLabel ? (
                      <Badge size="xs" color="teal" variant="light" radius="xl">
                        {item.minRankLabel}
                      </Badge>
                    ) : undefined
                  }
                  active={activeItem.slug === item.slug}
                  onClick={() => handleNav(item.slug)}
                  styles={{
                    root: {
                      borderRadius: 12,
                      padding: '10px 14px',
                      fontWeight: 600,
                      opacity: locked ? 0.65 : 1,
                    },
                  }}
                />
              );
            })}
          </Stack>
        </AppShell.Section>

        <Divider my="sm" color="rgba(255, 255, 255, 0.08)" />

        {/* Sidebar Footer */}
        <AppShell.Section>
          <Stack gap="xs">
            <Group justify="space-between" align="center" px="xs">
              <Group gap="xs">
                <Avatar
                  src={me.discord.avatar_url || null}
                  alt={me.discord.display_name}
                  size={32}
                  radius="xl"
                />
                <Box maw={150}>
                  <Text size="xs" fw={600} truncate>{me.discord.display_name}</Text>
                  <Text size="10px" c="green">● {staffRankName}</Text>
                </Box>
              </Group>
              <Button
                variant="subtle"
                color="red"
                size="compact-xs"
                onClick={handleLogout}
                aria-label="Logout"
              >
                <LuLogOut size={16} />
              </Button>
            </Group>
          </Stack>
        </AppShell.Section>
      </AppShell.Navbar>

      {/* Main Content Area */}
      <AppShell.Main
        onCopy={e => {
          let copiedText = window.getSelection()?.toString().trim() || '';
          if (!copiedText && e.target instanceof HTMLInputElement) {
            const start = e.target.selectionStart ?? 0;
            const end = e.target.selectionEnd ?? 0;
            copiedText = e.target.value.slice(start, end).trim() || e.target.value.trim();
          }
          if (copiedText) {
            logMutinyCommandCopy(copiedText, `Manual Copy (${activeItem.label})`, {
              page: location.pathname,
            });
          }
        }}
      >
        {isCurrentTabLocked ? (
          <RankRestrictedView
            item={activeItem}
            currentRankName={staffRankName}
            onReturnHome={() => handleNav('welcome')}
          />
        ) : (
          <>
            {activeItem.slug === 'welcome' && (
              <WelcomeTab me={me} onNavigate={handleNav} />
            )}
            {activeItem.slug === 'player-db' && (
              <PlayerDbPage me={{ ...me, discord_id: me.discord?.id ? Number(me.discord.id) : undefined }} canAdmin={staffLevel >= 4} />
            )}
            {activeItem.slug === 'base-checklists' && (
              <BaseChecklistsPage me={{ ...me, discord_id: me.discord?.id ? Number(me.discord.id) : undefined }} canAdmin={staffLevel >= 4} />
            )}
            {activeItem.slug === 'megabase-templates' && (
              <GangMegabaseTemplatesPage me={{ ...me, discord_id: me.discord?.id ? Number(me.discord.id) : undefined }} />
            )}
            {activeItem.slug === 'staff-ai' && (
              <StaffAiTab me={me} onReturnHome={() => handleNav('welcome')} />
            )}
            {activeItem.slug === 'sits' && (
              <SitCreditsTab me={me} />
            )}
            {activeItem.slug === 'details' && (
              <DetailsTab me={me} onReload={loadData} />
            )}
            {activeItem.slug === 'calculator' && (
              <PunishmentCalculatorTab me={me} />
            )}
            {activeItem.slug === 'handbook' && (
              <StaffHandbookTab />
            )}
            {activeItem.slug === 'rules' && (
              <ServerRulesTab />
            )}
            {activeItem.slug === 'training' && (
              <StaffTrainingTab />
            )}
          </>
        )}
      </AppShell.Main>
    </AppShell>
  );
}
