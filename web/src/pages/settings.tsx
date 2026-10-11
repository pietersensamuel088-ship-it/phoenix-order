import React, { useEffect, useState } from 'react';
import { ActionIcon, Avatar, Badge, Box, Button, Code, Group, NumberInput, Paper, SimpleGrid, Stack, Switch, Text, Title, Tooltip } from '@mantine/core';
import { LuSettings, LuShieldCheck } from 'react-icons/lu';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';
import { date } from '../lib/format';
import { Eyebrow, FormModal, PageHeader as Header } from '../components/common/blocks';
import { ChannelsCard } from '../components/discord/channels';
import { MeetingCard } from '../components/meeting/meeting-settings';

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  admin: 'Full administrator access to the Command Center, rank configuration, and Discord roles.',
  'mutiny.staff': 'Access to the Mutiny Staff Hub (welcome dashboard, staff commands, personal details).',
  'members.read': 'View active Discord roster, individual profiles, Steam IDs, and member history.',
  'members.rank': 'Elevate and demote member positions in the Phoenix Order hierarchy.',
  'blacklist.manage': 'Add, edit, remove, and sync Steam-enriched blacklist records.',
  'loa.read': 'View active and past leaves of absence for all members.',
  'loa.manage': 'Approve, create, amend, or terminate member leave of absence records.',
  'audit.read': 'Access the real-time operational audit log and delivery history.',
  'meetings.manage': 'Read and approve the weekly meeting forms members submit, and configure meeting times, custom meetings, and test DMs.',
};

// Interface preferences live in this browser's localStorage, which can throw (private mode, blocked storage).
const readPref = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const writePref = (key: string, value: boolean) => { try { localStorage.setItem(key, String(value)); } catch {} };
const prefs = {
  autoSync: () => readPref('po_autosync') !== 'false',
  glow: () => readPref('po_glow') !== 'false',
  compact: () => readPref('po_compact') === 'true',
};

function applyGlow(on: boolean) {
  document.body.classList.toggle('no-glow', !on);
}
function applyCompact(on: boolean) {
  document.body.classList.toggle('compact-view', on);
  if (on) document.documentElement.dataset.density = 'compact';
  else delete document.documentElement.dataset.density;
}

/** Apply the stored interface preferences (glow, density). Call once at startup. */
export function applyPreferences() {
  applyGlow(prefs.glow());
  applyCompact(prefs.compact());
}

function Value({ label, children }: { label: string; children: React.ReactNode }) {
  return <Box>
    <Text size="xs" c="dimmed" tt="uppercase" style={{ letterSpacing: 1 }}>{label}</Text>
    <Text fw={700}>{children}</Text>
  </Box>;
}

function TempPartyCard() {
  const [saved, setSaved] = useState<number>();
  const [hours, setHours] = useState<number | string>(24);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/temp-party/settings').then((v: Row) => { setSaved(v.max_hours); setHours(v.max_hours); }).catch((e: any) => notify.error(e.message));
  }, []);
  const save = async () => {
    setBusy(true);
    try {
      await api('/temp-party/settings', { method: 'PUT', body: JSON.stringify({ max_hours: Number(hours) }) });
      setSaved(Number(hours));
      notify.success(`Temp party max set to ${hours}h.`);
    } catch (e: any) {
      notify.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return <Paper p="lg" radius="md">
    <Stack gap="md">
      <Eyebrow>Temporary party</Eyebrow>
      <Text size="sm" c="dimmed">Longest temporary party membership a staff member can grant, in hours.</Text>
      <Group gap="xs" align="flex-end">
        <NumberInput label="Max hours" min={1} max={168} allowDecimal={false} w={160} value={hours} onChange={setHours} />
        <Button color="ember" loading={busy} disabled={saved === undefined || Number(hours) === saved || !Number.isInteger(Number(hours)) || Number(hours) < 1 || Number(hours) > 168} onClick={save}>Save</Button>
      </Group>
    </Stack>
  </Paper>;
}

export function SettingsPage({ me, stats, reload }: { me?: Row; stats?: Row; reload: () => void }) {
  const [autoSync, setAutoSync] = useState(prefs.autoSync);
  const [glowEffect, setGlowEffect] = useState(prefs.glow);
  const [compactMode, setCompactMode] = useState(prefs.compact);
  const [loggingOut, setLoggingOut] = useState(false);
  const [modal, setModal] = useState<'permissions' | 'preferences'>();

  const toggleAutoSync = (val: boolean) => {
    setAutoSync(val);
    writePref('po_autosync', val);
    notify.info(val ? 'Automatic 15s refresh enabled.' : 'Automatic background refresh paused.');
  };
  const toggleGlow = (val: boolean) => {
    setGlowEffect(val);
    writePref('po_glow', val);
    applyGlow(val);
  };
  const toggleCompact = (val: boolean) => {
    setCompactMode(val);
    writePref('po_compact', val);
    applyCompact(val);
  };

  const logout = async () => {
    if (!await confirmAction({
      title: 'Sign out of Command Center?',
      message: 'Your session will be closed and you will be returned to the public site.',
      confirmLabel: 'Sign out',
      danger: true,
    })) return;
    setLoggingOut(true);
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch { /* leave anyway */ }
    location.href = '/';
  };

  const myPermissions = new Set<string>(me?.permissions || []);
  const isAdmin = myPermissions.has('admin');
  const hasPermission = (perm: string) => isAdmin || myPermissions.has(perm) || (perm === 'loa.read' && myPermissions.has('loa.manage'));
  const totalPermissions = Object.keys(PERMISSION_DESCRIPTIONS).length;
  const grantedCount = Object.keys(PERMISSION_DESCRIPTIONS).filter(hasPermission).length;

  return <>
    <Header title="Settings & Staff Operations" subtitle="Personal session details, rank permissions, interface preferences, and system diagnostics." />
    <Stack gap="lg">
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <Paper p="lg" radius="md">
          <Stack gap="md">
            <Group justify="space-between">
              <Eyebrow>Staff profile</Eyebrow>
              <Group gap="xs">
                <Badge variant="light">{me?.rank?.name || 'Staff Member'}</Badge>
                <Tooltip label="Interface preferences">
                  <ActionIcon variant="default" onClick={() => setModal('preferences')} aria-label="Interface preferences"><LuSettings /></ActionIcon>
                </Tooltip>
              </Group>
            </Group>
            <Group gap="md" wrap="nowrap">
              <Avatar src={me?.avatar_url || null} size={64} radius="xl" alt="" color="ember">PO</Avatar>
              <Box miw={0}>
                <Title order={3}>{me?.display_name || 'Staff Member'}</Title>
                <Text size="sm" c="dimmed">@{me?.username || 'user'} · Discord ID <Code>{me?.discord_id}</Code></Text>
                {me?.steam_id64 && <Text size="xs" c="dimmed">SteamID64: <Code>{me.steam_id64}</Code></Text>}
              </Box>
            </Group>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
              <Value label="Assigned Rank">{me?.rank?.name || 'Staff'}</Value>
              <Value label="Hierarchy Position">Level {me?.rank_position ?? me?.rank?.position ?? '—'}</Value>
              <Value label="Staff Clearance">{isAdmin ? 'Administrator (Full)' : `${grantedCount} of ${totalPermissions} permissions`}</Value>
              <Value label="Joined Order">{date(me?.joined_at)}</Value>
            </SimpleGrid>
            <Group gap="xs">
              <Button variant="default" leftSection={<LuShieldCheck />} onClick={() => setModal('permissions')}>Clearance & permissions</Button>
              <Button variant="default" component="a" href="/member">Open Member Panel →</Button>
              <Button color="red" onClick={logout} loading={loggingOut}>Sign out</Button>
            </Group>
          </Stack>
        </Paper>

        <Paper p="lg" radius="md">
          <Stack gap="md">
            <Eyebrow>System & synchronization</Eyebrow>
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="md">
              <Value label="Active Members">{stats?.members ?? '—'}</Value>
              <Value label="Active LOAs">{stats?.active_loas ?? '—'}</Value>
              <Value label="Blacklist Entries">{stats?.active_blacklists ?? '—'}</Value>
            </SimpleGrid>
            <Group>
              <Button variant="default" onClick={reload}>⟳ Force System Refresh</Button>
            </Group>
          </Stack>
        </Paper>
      </SimpleGrid>

      {isAdmin && <ChannelsCard />}
      {isAdmin && <TempPartyCard />}
      {hasPermission('meetings.manage') && <MeetingCard />}
    </Stack>

    {modal === 'permissions' && <FormModal title="Clearance & permissions" close={() => setModal(undefined)}>
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          {isAdmin ? 'Your rank has full administrator access.' : `Your rank grants ${grantedCount} of ${totalPermissions} permissions.`}
          {' '}Permissions come from your Discord rank and are managed on the Ranks page.
        </Text>
        <Stack gap="xs">
          {Object.entries(PERMISSION_DESCRIPTIONS).map(([perm, description]) => {
            const has = hasPermission(perm);
            return <Paper key={perm} p="sm" radius="sm" opacity={has ? 1 : 0.6}>
              <Group gap="xs" mb={4}>
                <Code>{perm}</Code>
                <Badge size="sm" variant="light" color={has ? 'teal' : 'gray'} ml="auto">{has ? 'Granted' : 'Locked'}</Badge>
              </Group>
              <Text size="sm" c="dimmed">{description}</Text>
            </Paper>;
          })}
        </Stack>
      </Stack>
    </FormModal>}

    {modal === 'preferences' && <FormModal title="Interface preferences" close={() => setModal(undefined)}>
      <Stack gap="lg">
        <Text size="sm" c="dimmed">Saved in this browser only.</Text>
        <Switch
          checked={autoSync}
          onChange={e => toggleAutoSync(e.currentTarget.checked)}
          label="Live 15-second background auto-sync"
          description="Automatically synchronizes operational records while this tab is active."
        />
        <Switch
          checked={glowEffect}
          onChange={e => toggleGlow(e.currentTarget.checked)}
          label="Phoenix ambient ember glow"
          description="Renders animated background glow and ember breathing effects."
        />
        <Switch
          checked={compactMode}
          onChange={e => toggleCompact(e.currentTarget.checked)}
          label="High-density compact layout"
          description="Condenses spacing on tables and roster views for larger screens."
        />
      </Stack>
    </FormModal>}
  </>;
}
