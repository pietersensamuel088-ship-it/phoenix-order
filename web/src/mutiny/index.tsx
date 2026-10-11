import React, { useEffect, useState } from 'react';
import {
  Anchor, AppShell, Avatar, Badge, Box, Burger, Button, Center, Container,
  Divider, Group, Loader, NavLink, ScrollArea, Stack, Text, Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  LuArrowLeft, LuLogOut, LuShieldAlert, LuShieldCheck,
} from 'react-icons/lu';
import { api } from '../api';
import { linkHandler, navigate } from '../router';
import { startDiscordLogin } from '../pages/session';
import { BRAND_GRADIENT } from '../theme';
import { MUTINY_NAV_ITEMS, MUTINY_PATH, MutinyMe, MutinyNavItem } from './shared';
import { WelcomeTab } from './welcome';
import { DetailsTab } from './details';
import { PunishmentCalculatorTab } from './punishment-calculator';
import { ServerRulesTab } from './server-rules';
import { PlaceholderTab } from './placeholder';

function AccessDenied({ error }: { error?: string }) {
  const [busy, setBusy] = useState(false);
  const reauth = async () => {
    setBusy(true);
    await startDiscordLogin('/mutiny');
    setBusy(false);
  };

  return (
    <Center mih="100vh" p="md" style={{ background: '#090a0d' }}>
      <Stack align="center" gap="md" maw={520} ta="center">
        <Box
          p="lg"
          style={{
            background: 'radial-gradient(circle, rgba(255, 60, 40, 0.15) 0%, transparent 70%)',
            borderRadius: '50%',
          }}
        >
          <LuShieldAlert size={64} color="#ff442b" />
        </Box>

        <Title order={1} tt="uppercase" style={{ letterSpacing: '1px' }}>
          Mutiny Staff Hub
        </Title>
        <Badge color="red" variant="filled" size="lg">Restricted Access</Badge>

        <Text c="dimmed" style={{ lineHeight: 1.6 }}>
          {error || 'This section is strictly for authorized Mutiny staff members. Access is restricted and requires the Mutiny Staff role to be assigned by an authorized website staff member.'}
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
          If you believe this is an error, verify that you have logged in with the correct Discord account or ask an administrator to grant your staff rank.
        </Text>
      </Stack>
    </Center>
  );
}

export function MutinyStaffHub({ path }: { path: string }) {
  const [opened, { toggle, close }] = useDisclosure(false);
  const [me, setMe] = useState<MutinyMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const slug = path.replace(/^\/mutiny\/?/, '') || 'welcome';
  const activeItem = MUTINY_NAV_ITEMS.find(item => item.slug === slug) || MUTINY_NAV_ITEMS[0];

  const loadData = () => {
    setLoading(true);
    api('/mutiny/me')
      .then(res => {
        setMe(res);
        setError(null);
      })
      .catch(e => {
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
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    location.href = '/';
  };

  if (loading) {
    return (
      <Center mih="100vh" style={{ background: '#090a0d' }}>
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

  return (
    <AppShell
      header={{ height: 64 }}
      navbar={{ width: 280, breakpoint: 'md', collapsed: { mobile: !opened } }}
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
        style={{
          background: 'rgba(11, 12, 15, 0.95)',
          borderBottom: '1px solid rgba(255, 104, 38, 0.2)',
          backdropFilter: 'blur(12px)',
        }}
      >
        <Group justify="space-between" h="100%">
          <Group gap="sm">
            <Burger opened={opened} onClick={toggle} hiddenFrom="md" size="sm" />
            <Anchor href="/" underline="never">
              <Group gap={6}>
                <Text fw={800} size="lg" tt="uppercase" style={{ letterSpacing: '1px', color: '#fff' }}>
                  MUTINY <Text span inherit c="ember">STAFF</Text>
                </Text>
                <Badge color="orange" variant="light" size="xs">HUB</Badge>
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
                style={{ border: '2px solid #ff6826' }}
              />
              <Box>
                <Text size="xs" fw={700} truncate maw={140}>{me.discord.display_name}</Text>
                <Text size="10px" c="dimmed">{me.rank?.name || 'Staff'}</Text>
              </Box>
            </Group>
            <Button
              component="a"
              href="/"
              variant="default"
              size="xs"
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
        style={{
          background: 'rgba(14, 15, 19, 0.98)',
          borderRight: '1px solid rgba(255, 104, 38, 0.16)',
        }}
      >
        <AppShell.Section grow component={ScrollArea}>
          <Stack gap="xs">
            <Text size="xs" fw={700} c="dimmed" tt="uppercase" px="xs" mt="xs">
              Dashboard
            </Text>
            {MUTINY_NAV_ITEMS.filter(item => item.category === 'core').map(item => (
              <NavLink
                key={item.slug}
                label={item.label}
                leftSection={item.icon}
                active={activeItem.slug === item.slug}
                onClick={() => handleNav(item.slug)}
                styles={{
                  root: {
                    borderRadius: 6,
                    fontWeight: 600,
                  },
                }}
              />
            ))}

            <Text size="xs" fw={700} c="dimmed" tt="uppercase" px="xs" mt="md">
              Operations & Tools
            </Text>
            {MUTINY_NAV_ITEMS.filter(item => item.category === 'operations').map(item => (
              <NavLink
                key={item.slug}
                label={item.label}
                leftSection={item.icon}
                rightSection={item.isFuture ? <Badge size="xs" variant="outline" color="orange">Soon</Badge> : undefined}
                active={activeItem.slug === item.slug}
                onClick={() => handleNav(item.slug)}
                styles={{
                  root: {
                    borderRadius: 6,
                    fontWeight: 600,
                  },
                }}
              />
            ))}

            <Text size="xs" fw={700} c="dimmed" tt="uppercase" px="xs" mt="md">
              Staff Resources
            </Text>
            {MUTINY_NAV_ITEMS.filter(item => item.category === 'resources').map(item => (
              <NavLink
                key={item.slug}
                label={item.label}
                leftSection={item.icon}
                rightSection={item.isFuture ? <Badge size="xs" variant="outline" color="orange">Soon</Badge> : undefined}
                active={activeItem.slug === item.slug}
                onClick={() => handleNav(item.slug)}
                styles={{
                  root: {
                    borderRadius: 6,
                    fontWeight: 600,
                  },
                }}
              />
            ))}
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
                <Box maw={140}>
                  <Text size="xs" fw={600} truncate>{me.discord.display_name}</Text>
                  <Text size="10px" c="green">● Staff Active</Text>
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
      <AppShell.Main>
        {activeItem.slug === 'welcome' && (
          <WelcomeTab me={me} onNavigate={handleNav} />
        )}
        {activeItem.slug === 'details' && (
          <DetailsTab me={me} onReload={loadData} />
        )}
        {activeItem.slug === 'calculator' && (
          <PunishmentCalculatorTab />
        )}
        {activeItem.slug === 'rules' && (
          <ServerRulesTab />
        )}
        {activeItem.isFuture && (
          <PlaceholderTab item={activeItem} onReturnHome={() => handleNav('welcome')} />
        )}
      </AppShell.Main>
    </AppShell>
  );
}
