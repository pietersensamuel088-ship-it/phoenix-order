import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppShell, Badge, Box, Burger, Button, Code, Group, NavLink, ScrollArea, Stack, Text, Title, Tooltip, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { LuArrowLeft, LuChevronDown, LuRefreshCw } from 'react-icons/lu';
import { api, isUnauthorized, Row } from '../lib/api';
import { notify } from '../app/ui';
import { Ambient, EmptyState } from '../components/common/blocks';
import { linkHandler, navigate } from '../app/router';
import { startDiscordLogin } from '../lib/session';
import { readStorage, useStoredState } from '../lib/storage';
import { CC, allPages, navIcons, navPermission, navSections, pageSlug, COLLAPSED_KEY, parseCollapsed } from '../components/command-center/nav';
import { Dashboard, Table } from '../components/command-center/dashboard';
import { MembersPage, ProfileModal } from './members';
import { TicketsPage } from './tickets';
import { BlacklistPage } from './blacklist';
import { MeetingFormsPage } from './meeting-forms';
import { MeetingsHistoryPage } from './meetings-history';
import { LOAPage } from './loa';
import { RanksPage } from './ranks';
import { BaseInfoPage } from './base-info';
import { GiveawayPage } from './giveaway';
import { AnnouncementsPage } from './announcements';
import { AuditLogsPage } from './audit';
import { SettingsPage } from './settings';
import { GameAlertsPage } from './game-alerts';
import { HallOfFamePage } from './member/hall-of-fame';
import { TicketSettingsPage } from './ticket-settings';
import { TicketTranscriptsPage } from './ticket-transcripts';
import { BaseChecklistsPage } from './base-checklists';
import { PlayerDbPage } from './player-db';
import { GangMegabaseTemplatesPage } from './gang-megabase-templates';

/** Same rule as the backend's `require()`: admin implies everything, loa.manage implies loa.read. */
export const hasPermission = (permissions: string[] | undefined, permission: string) =>
  !!permissions && (permissions.includes('admin') || permissions.includes(permission) || (permission === 'loa.read' && permissions.includes('loa.manage')));

// What the shell loads on every refresh, and the permission each endpoint needs (undefined = any staff).
const SOURCES: { key: string; path: string; permission?: string }[] = [
  { key: 'stats', path: '/dashboard' },
  { key: 'ranks', path: '/ranks' },
  { key: 'members', path: '/members', permission: 'members.read' },
  { key: 'tickets', path: '/admin/tickets', permission: 'members.read' },
  { key: 'loas', path: '/loas', permission: 'loa.read' },
  { key: 'blacklists', path: '/blacklists', permission: 'blacklist.manage' },
  { key: 'audit', path: '/audit-logs', permission: 'audit.read' },
  { key: 'roles', path: '/discord-roles', permission: 'admin' },
];

const autoSyncEnabled = () => readStorage('po_autosync') !== 'false';

export function CommandCenter({ path }: { path: string }) {
  const [navOpened, nav] = useDisclosure(false);
  const [collapsed, setCollapsed] = useStoredState(COLLAPSED_KEY, parseCollapsed, v => JSON.stringify(v));
  const toggleGroup = (label: string) => setCollapsed(collapsed.includes(label) ? collapsed.filter(l => l !== label) : [...collapsed, label]);

  const [, slug = '', param] = path.slice(CC.length).split('/');
  const page = allPages.find(item => pageSlug(item) === slug);
  useEffect(() => { if (!slug) navigate(`${CC}/dashboard`, { replace: true }); }, [slug]);
  useEffect(() => { document.title = `${page || 'Not found'} · Phoenix Order Command Center`; }, [page]);

  const [me, setMe] = useState<Row>(), [data, setData] = useState<Row>({}), [failed, setFailed] = useState<Record<string, string>>({});
  const [error, setError] = useState<{ message: string; login: boolean }>(), [refreshing, setRefreshing] = useState(false), [lastSync, setLastSync] = useState<Date>();
  const mounted = useRef(true), inFlight = useRef<Promise<void> | undefined>(undefined), timers = useRef<number[]>([]);
  useEffect(() => () => { mounted.current = false; timers.current.forEach(window.clearTimeout); }, []);

  // Single-flight: the 15s timer, window focus and the Refresh button share one request instead of racing.
  const reload = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    const run = async () => {
      setRefreshing(true);
      try {
        const who: Row = await api('/me');
        const permitted = SOURCES.filter(source => !source.permission || hasPermission(who.permissions, source.permission));
        const results = await Promise.allSettled(permitted.map(source => api(source.path)));
        if (!mounted.current) return;
        const next: Row = {}, errors: Record<string, string> = {};
        results.forEach((result, i) => {
          if (result.status === 'fulfilled') next[permitted[i].key] = result.value;
          else errors[permitted[i].key] = result.reason?.message || 'Request failed';
        });
        setMe(who); setData(old => ({ ...old, ...next })); setFailed(errors); setLastSync(new Date()); setError(undefined);
      } catch (e: any) {
        if (mounted.current) setError({ message: e.message, login: isUnauthorized(e) });
      } finally {
        inFlight.current = undefined;
        if (mounted.current) setRefreshing(false);
      }
    };
    inFlight.current = run();
    return inFlight.current;
  }, []);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(() => { if (mounted.current) fn(); }, ms)); };
  // Queue-backed actions: refresh now, and again once the bot has had time to process them.
  const reloadAfterQueue = () => { reload(); later(reload, 7000); };

  useEffect(() => {
    reload();
    const refresh = () => { if (document.visibilityState === 'visible' && autoSyncEnabled()) reload(); };
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [reload]);

  const can = (permission: string) => hasPermission(me?.permissions, permission);

  // Member profile modal, routed as /command-center/members/:id. Responses for a member we already left are ignored.
  const profileId = page === 'Members' ? param : undefined;
  const [profile, setProfile] = useState<Row>();
  const currentProfile = useRef(profileId); currentProfile.current = profileId;
  const loadProfile = useCallback((id: string) => api(`/members/${id}`)
    .then((value: Row) => { if (currentProfile.current === id) setProfile(value); })
    .catch((e: any) => { if (currentProfile.current === id) { notify.error(e.message); navigate(`${CC}/members`, { replace: true }); } }), []);
  useEffect(() => { setProfile(undefined); if (profileId) loadProfile(profileId); }, [profileId, loadProfile]);

  const sourceError = (key: string) => failed[key] ? <Alert color="red" title="Some data could not be loaded" mb="md">{failed[key]}</Alert> : null;

  let content: React.ReactNode;
  if (error) content = <EmptyState title={error.login ? 'Your session has expired' : 'Command Center unavailable'}
    action={error.login ? <Button onClick={startDiscordLogin}>Log in with Discord</Button> : <Button variant="default" onClick={() => reload()}>Try again</Button>}>
    {error.login ? 'Log in again to keep working.' : <>{error.message}<br />Check that your Discord account has a configured Phoenix Order staff rank.</>}
  </EmptyState>;
  else if (!page) content = <EmptyState title="Page not found" action={<Button onClick={() => navigate(`${CC}/dashboard`)}>Go to dashboard</Button>}>
    There is no Command Center page at <Code>{path}</Code>.
  </EmptyState>;
  else if (me && navPermission[page] && !can(navPermission[page])) content = <EmptyState title="No access">
    Your rank does not include the <Code>{navPermission[page]}</Code> permission needed for {page}.
  </EmptyState>;
  else if (page === 'Dashboard') content = <>{sourceError('stats')}<Dashboard stats={data.stats || {}} /></>;
  else if (page === 'Hall of Fame') content = <HallOfFamePage currentDiscordId={me?.discord_id} />;
  else if (page === 'Members') content = <>{sourceError('members')}<MembersPage rows={data.members || []} ranks={data.ranks || []} onProfile={id => navigate(`${CC}/members/${id}`)} /></>;
  else if (page === 'Tickets') content = <>{sourceError('tickets')}<TicketsPage rows={data.tickets || []} canAdmin={can('admin')} reload={reload} /></>;
  else if (page === 'Discord Ticket Transcripts') content = <TicketTranscriptsPage />;
  else if (page === 'Ticket Settings') content = <TicketSettingsPage />;
  else if (page === 'Blacklist') content = <>{sourceError('blacklists')}<BlacklistPage rows={data.blacklists || []} members={data.members || []} reload={reloadAfterQueue} /></>;
  else if (page === 'Meetings') content = <MeetingFormsPage />;
  else if (page === 'Meeting History') content = <MeetingsHistoryPage />;
  else if (page === 'LOA') content = <>{sourceError('loas')}<LOAPage rows={data.loas || []} members={data.members || []} reload={reloadAfterQueue} /></>;
  else if (page === 'Ranks') content = <>{sourceError('ranks')}<RanksPage ranks={data.ranks || []} roles={data.roles || []} canEdit={can('admin')} reload={reload} /></>;
  else if (page === 'Discord Roles') content = <>{sourceError('roles')}<Table title="Synced Discord roles" rows={data.roles || []} columns={['name', 'role_id', 'position', 'managed', 'is_rank', 'suggested']} /></>;
  else if (page === 'Base Info') content = <BaseInfoPage canEdit={can('admin')} />;
  else if (page === 'Base Checklists') content = <BaseChecklistsPage me={me} canAdmin={can('admin')} />;
  else if (page === 'Player Database') content = <PlayerDbPage me={me} canAdmin={can('admin')} initialPlayerId={param} />;
  else if (page === 'Gang Megabase Templates') content = <GangMegabaseTemplatesPage me={me} />;
  else if (page === 'Giveaway') content = <GiveawayPage wheelId={param} />;
  else if (page === 'Announcements') content = <AnnouncementsPage members={data.members || []} ranks={data.ranks || []} />;
  else if (page === 'Game Alerts') content = <GameAlertsPage canReset={can('admin')} />;
  else if (page === 'Audit Logs') content = <>{sourceError('audit')}<AuditLogsPage rows={data.audit || []} /></>;
  else content = <SettingsPage me={me} stats={data.stats || {}} reload={reload} />;

  const sections = navSections
    .map(section => ({ ...section, items: section.items.filter(item => !navPermission[item] || !me || can(navPermission[item])) }))
    .filter(section => section.items.length);

  return <AppShell layout="alt" header={{ height: 72 }} navbar={{ width: 292, breakpoint: 'sm', collapsed: { mobile: !navOpened } }} padding="lg">
    <AppShell.Header>
      <Group h="100%" px="lg" justify="space-between" wrap="nowrap">
        <Group gap="sm" wrap="nowrap" miw={0}>
          <Burger opened={navOpened} onClick={nav.toggle} hiddenFrom="sm" size="sm" aria-label={navOpened ? 'Close navigation' : 'Open navigation'} />
          <Box miw={0}>
            <Text size="xs" fw={700} c="ember" className="u-letter-spacing-3px">STAFF SYSTEM</Text>
            <Title order={1} fz={{ base: 32, sm: 42 }} tt="uppercase" lh={1} className="po-header-title u-ellipsis-line">{page || 'Not found'}</Title>
          </Box>
        </Group>
        <Group gap="sm" wrap="nowrap">
          <Text size="xs" c="dimmed" visibleFrom="md">{lastSync ? `Updated ${lastSync.toLocaleTimeString()}` : 'Connecting…'}</Text>
          <Tooltip label="Refresh live data">
            <Button variant="default" size="sm" leftSection={<LuRefreshCw />} loading={refreshing} onClick={() => reload()}>Refresh</Button>
          </Tooltip>
          <Badge variant="outline" color="gray" size="lg" radius="sm" visibleFrom="sm" c="dimmed">ID {me?.discord_id || '…'}</Badge>
        </Group>
      </Group>
    </AppShell.Header>

    <AppShell.Navbar p="sm">
      <AppShell.Section>
        <UnstyledButton component="a" href="/" px={8} pt={4} pb="sm" display="block" className="u-border-bottom-1px-solid-ff863526">
          <Group gap={11} wrap="nowrap">
            <span className="po-crest" aria-hidden>✦</span>
            <Box>
              <Text ff="heading" fw={700} fz={24} lh={1} className="u-letter-spacing-2-5px">PHOENIX <Text span inherit c="ember.5">ORDER</Text></Text>
              <Text fz={9} fw={600} c="#8f827e" mt={6} className="u-letter-spacing-2-2px">STAFF COMMAND</Text>
            </Box>
          </Group>
        </UnstyledButton>
        <Group gap={11} wrap="nowrap" p="sm" mt="sm" mx={4} className="po-intro">
          <span className="po-intro-badge" aria-hidden>PO</span>
          <Box>
            <Text fz={12} fw={700} c="#f4e9e2">Command Center</Text>
            <Text fz={10} c="#928a87">Operational control</Text>
          </Box>
        </Group>
      </AppShell.Section>
      <AppShell.Section grow component={ScrollArea} my="sm">
        {sections.map(section => {
          const holdsPage = section.items.includes(page as string), shut = collapsed.includes(section.label) && !holdsPage;
          return <NavLink key={section.label} label={<Text fz={9} fw={700} c="#9e7160" tt="uppercase" className="u-letter-spacing-2px">{section.label}</Text>}
            opened={!shut} onChange={() => { if (!holdsPage) toggleGroup(section.label); }} childrenOffset={0}
            rightSection={<Group gap={6} wrap="nowrap"><Badge size="xs" variant="light" color="gray">{section.items.length}</Badge><LuChevronDown style={{ transform: shut ? 'rotate(-90deg)' : undefined, transition: 'transform 150ms' }} /></Group>}
            disableRightSectionRotation>
            {section.items.map(item => {
              const href = `${CC}/${pageSlug(item)}`;
              return <NavLink key={item} component="a" href={href} label={item} leftSection={navIcons[item]} active={page === item}
                aria-current={page === item ? 'page' : undefined} onClick={linkHandler(href, nav.close)} variant="light" />;
            })}
          </NavLink>;
        })}
      </AppShell.Section>
      <AppShell.Section>
        <Stack gap="xs" p="xs" pt="sm" className="u-border-top-1px-solid-ff883126">
          <Group gap="xs" wrap="nowrap">
            <span className="po-live-dot" data-offline={error ? true : undefined} aria-hidden />
            <Box miw={0}>
              <Text size="sm" fw={600}>Staff session</Text>
              <Text size="xs" c="dimmed" truncate>{me?.discord_id ? `ID ${me.discord_id}` : error ? 'Disconnected' : 'Connecting…'}</Text>
            </Box>
          </Group>
          <Button component="a" href="/" variant="subtle" color="gray" size="xs" leftSection={<LuArrowLeft />} justify="flex-start">Return to public site</Button>
        </Stack>
      </AppShell.Section>
    </AppShell.Navbar>

    <AppShell.Main>
      <Box maw={1500} key={page || path} className="po-page">{content}</Box>
    </AppShell.Main>

    {profile && profileId && <ProfileModal data={profile} close={() => navigate(`${CC}/members`)} can={can} ranks={data.ranks || []}
      actorPosition={me?.rank_position} isAdmin={can('admin')}
      onDone={() => { reloadAfterQueue(); const id = profile.member.discord_id; later(() => { if (currentProfile.current === id) loadProfile(id); }, 7000); }} />}
    <Ambient />
  </AppShell>;
}

