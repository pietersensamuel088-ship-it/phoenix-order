import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor, AppShell, Avatar, Badge, Box, Burger, Button, Center, Code, Group, NavLink, ScrollArea, Stack, Text, Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  LuArrowLeft, LuBellRing, LuCalendarClock, LuCalendarPlus, LuClipboardPen, LuCrown, LuGamepad2, LuHistory, LuInbox, LuLogIn,
  LuMegaphone, LuNotebookText, LuTrophy, LuUserRound, LuUsers,
} from 'react-icons/lu';
import { api, Row } from '../../lib/api';
import { presenceLabels, presenceOf } from '../../lib/format';
import { Ambient, EmptyState, Eyebrow } from '../../components/common/blocks';
import { linkHandler, navigate } from '../../app/router';
import { notify } from '../../app/ui';
import { startDiscordLogin } from '../../lib/session';
import { MP } from './shared';
import { Loading } from '../../components/common/feedback';
import { PresenceIndicator } from '../../components/common/presence';
import { ProfilePage, SteamPage } from './profile';
import { MeetingFormPage } from './meeting-form';
import { FormsPage } from './tickets';
import { MyLoaPage, SubmitLoaPage } from './loa';
import { AnnouncementsPage, HistoryPage, MeetingsPage, RanksPage, RosterPage } from './info';
import { HallOfFamePage } from './hall-of-fame';
import { AlertsHeaderActions, AlertsPage } from './alerts';

const navItems = [
  { slug: 'profile', label: 'My Profile', icon: <LuUserRound /> },
  { slug: 'steam', label: 'Steam Account', icon: <LuGamepad2 /> },
  { slug: 'meeting-form', label: 'Weekly Meeting', icon: <LuClipboardPen /> },
  { slug: 'forms', label: 'Forms & Tickets', icon: <LuInbox /> },
  { slug: 'my-loa', label: 'My LOA', icon: <LuCalendarClock /> },
  { slug: 'history', label: 'My Activity', icon: <LuHistory /> },
  { slug: 'hall-of-fame', label: 'Hall of Fame', icon: <LuTrophy /> },
  { slug: 'roster', label: 'Roster', icon: <LuUsers /> },
  { slug: 'ranks', label: 'Rank Hierarchy', icon: <LuCrown /> },
  { slug: 'announcements', label: 'Announcements', icon: <LuMegaphone /> },
  { slug: 'meetings', label: 'Meeting Notes', icon: <LuNotebookText /> },
  { slug: 'submit-loa', label: 'Request LOA', icon: <LuCalendarPlus /> },
  { slug: 'alerts', label: 'Game Alerts', icon: <LuBellRing /> },
];
const navGroups = [
  { label: 'My Account', slugs: ['profile', 'steam', 'my-loa', 'history'] },
  { label: 'In Game', slugs: ['alerts'] },
  { label: 'The Order', slugs: ['hall-of-fame', 'roster', 'ranks'] },
  { label: 'Updates', slugs: ['announcements', 'meetings'] },
  { label: 'Actions', slugs: ['meeting-form', 'forms', 'submit-loa'] },
];

function AccessDenied({ error }: { error: string }) {
  const [busy, setBusy] = useState(false);
  const login = async () => {
    setBusy(true);
    await startDiscordLogin();
    setBusy(false);
  };
  return (
    <Center mih="100vh" p="md">
      <Stack align="center" gap="md" maw={480} ta="center">
        <Anchor href="/" underline="never" c="inherit">
          <Title order={3} tt="uppercase">Phoenix <Text span inherit c="ember">Order</Text></Title>
        </Anchor>
        <Title order={1} tt="uppercase">Access denied</Title>
        <Text c="dimmed">{error}</Text>
        <Group justify="center">
          <Button leftSection={<LuLogIn />} loading={busy} onClick={login}>Log in with Discord</Button>
          <Button component="a" href="/" variant="default">Return home</Button>
        </Group>
      </Stack>
    </Center>
  );
}

export function MemberPanel({ path }: { path: string }) {
  const slug = path.slice(MP.length + 1) || 'profile';
  const current = navItems.find(n => n.slug === slug);
  const [me, setMe] = useState<Row>();
  const [error, setError] = useState('');
  const [opened, { toggle, close }] = useDisclosure(false);
  const alive = useRef(true);
  const loaded = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const loadMe = useCallback(async () => {
    try {
      const value = await api('/member/me');
      if (alive.current) { loaded.current = true; setMe(value); setError(''); }
    } catch (e) {
      const message = (e as Error).message || 'Could not load your member profile.';
      // First load failing means "no access"; a failed refresh keeps the panel and just reports it.
      if (!alive.current) return;
      if (loaded.current) notify.error(message);
      else setError(message);
    }
  }, []);

  useEffect(() => { loadMe(); }, [loadMe]);
  const [version, setVersion] = useState('');
  useEffect(() => { api('/version').then((v: Row) => setVersion(v.version)).catch(() => {}); }, []);
  useEffect(() => {
    document.title = `${current?.label || 'Not found'} · Member Panel · Phoenix Order`;
  }, [current]);

  if (error && !me) return <AccessDenied error={error} />;

  let content: React.ReactNode;
  if (!me) content = <Loading label="Loading your profile…" />;
  else if (slug === 'profile') content = <ProfilePage me={me} />;
  else if (slug === 'steam') content = <SteamPage me={me} onChanged={loadMe} />;
  else if (slug === 'meeting-form') content = <MeetingFormPage />;
  else if (slug === 'forms') content = <FormsPage />;
  else if (slug === 'my-loa') content = <MyLoaPage />;
  else if (slug === 'history') content = <HistoryPage />;
  else if (slug === 'submit-loa') content = <SubmitLoaPage me={me} onSubmitted={loadMe} />;
  else if (slug === 'hall-of-fame') content = <HallOfFamePage currentDiscordId={me.discord_id} />;
  else if (slug === 'roster') content = <RosterPage />;
  else if (slug === 'ranks') content = <RanksPage currentRoleId={me.rank?.role_id} />;
  else if (slug === 'announcements') content = <AnnouncementsPage />;
  else if (slug === 'meetings') content = <MeetingsPage />;
  else if (slug === 'alerts') content = <AlertsPage me={me} onChanged={loadMe} />;
  else content = (
    <EmptyState
      title="Not found"
      action={<Button onClick={() => navigate(`${MP}/profile`)}>Go to profile</Button>}
    >
      Page <Code>/{slug}</Code> does not exist.
    </EmptyState>
  );

  const status = presenceOf(me || {});

  return (
    <AppShell
      layout="alt"
      header={{ height: 72 }}
      navbar={{ width: 292, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="lg"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap" miw={0}>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={opened ? 'Close navigation' : 'Open navigation'}
            />
            <Box miw={0}>
              <Eyebrow>Member Panel</Eyebrow>
              <Title order={1} fz={{ base: 28, sm: 38 }} lh={1} tt="uppercase" lineClamp={1} className="po-header-title">{current?.label || 'Member Panel'}</Title>
            </Box>
          </Group>
          <Group gap="xs" wrap="nowrap">
            {slug === 'alerts' && me && <AlertsHeaderActions me={me} onChanged={loadMe} />}
            <Badge variant="outline" color="gray" size="lg" radius="sm" c="dimmed" visibleFrom="xs">ID {me?.discord_id || '…'}</Badge>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar>
        <AppShell.Section p="sm" pb={0}>
          <Anchor href="/" underline="never" c="inherit" aria-label="Phoenix Order home" display="block" px={8} pt={4} pb="sm" className="u-border-bottom-1px-solid-ff863526">
            <Group gap={11} wrap="nowrap">
              <span className="po-crest" aria-hidden>✦</span>
              <Box>
                <Text ff="heading" fw={700} fz={24} lh={1} className="u-letter-spacing-2-5px">
                  PHOENIX <Text span inherit c="ember.5">ORDER</Text>
                </Text>
                <Text fz={9} fw={600} c="#8f827e" mt={6} className="u-letter-spacing-2-2px">MEMBER PANEL</Text>
              </Box>
            </Group>
          </Anchor>
        </AppShell.Section>

        <AppShell.Section px="sm" py="sm">
          <Group gap="sm" wrap="nowrap" p="sm" mx={4} className="po-intro">
            <Avatar src={me?.avatar_url || null} radius="xl" alt={me ? `${me.display_name}'s avatar` : 'Member avatar'}>
              PO
            </Avatar>
            <Box miw={0}>
              <Text size="sm" fw={700} truncate>{me?.display_name || 'Member'}</Text>
              <Text size="xs" c="dimmed" truncate>{me?.rank?.name || 'Unranked'}</Text>
            </Box>
          </Group>
        </AppShell.Section>

        <AppShell.Section grow component={ScrollArea} px="xs">
          <Box component="nav" aria-label="Member panel">
            {navGroups.map(group => (
              <Box key={group.label} mb="sm">
                <Text fz={9} fw={700} c="#9e7160" tt="uppercase" px="sm" mb={4} className="u-letter-spacing-2px">
                  {group.label}
                </Text>
                {group.slugs.map(itemSlug => {
                  const item = navItems.find(n => n.slug === itemSlug)!;
                  const to = `${MP}/${item.slug}`;
                  const active = slug === item.slug;
                  return (
                    <NavLink
                      key={item.slug}
                      component="a"
                      href={to}
                      label={item.label}
                      leftSection={item.icon}
                      active={active}
                      aria-current={active ? 'page' : undefined}
                      onClick={linkHandler(to, close)}
                      variant="light"
                    />
                  );
                })}
              </Box>
            ))}
          </Box>
        </AppShell.Section>

        <AppShell.Section p="md" className="u-border-top-1px-solid-ff883126">
          <Group gap="sm" wrap="nowrap" mb="sm">
            <PresenceIndicator status={status} size={10} offset={0}>
              <Box w={8} h={8} />
            </PresenceIndicator>
            <Box miw={0}>
              <Text size="sm" fw={700}>Member session</Text>
              <Text size="xs" c="dimmed" truncate>
                {me ? `ID ${me.discord_id} · ${presenceLabels[status] || presenceLabels.offline}` : 'Connecting…'}
              </Text>
            </Box>
          </Group>
          <NavLink component="a" href="/" label="Return to public site" leftSection={<LuArrowLeft />} />
          {version && <Text size="xs" c="dimmed" ta="center" mt="xs">v{version}</Text>}
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        <Box key={slug} maw={1200} className="po-page">{content}</Box>
      </AppShell.Main>
      <Ambient />
    </AppShell>
  );
}
