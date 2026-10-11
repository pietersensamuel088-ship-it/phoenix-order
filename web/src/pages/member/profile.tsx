import React, { useState } from 'react';
import {
  Alert, Anchor, Avatar, Badge, Box, Button, Code, Group, Paper, SimpleGrid, Stack, Text, TextInput, Title,
} from '@mantine/core';
import { LuCalendarClock, LuExternalLink, LuGamepad2, LuShieldCheck, LuZap } from 'react-icons/lu';
import { api, Row } from '../../lib/api';
import { notify, confirmAction } from '../../app/ui';
import { BRAND_GRADIENT } from '../../app/theme';
import { date, dateShort, presenceColors, presenceLabels, presenceOf } from '../../lib/format';
import { PageHeader } from '../../components/common/blocks';
import { linkHandler } from '../../app/router';
import { MP } from './shared';
import { PresenceIndicator } from '../../components/common/presence';

/** Only allow https links coming from third parties (e.g. the Steam profile URL). */
const safeHttps = (url: unknown) => typeof url === 'string' && url.startsWith('https://') ? url : undefined;

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return <Paper p="md" radius="md">
    <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">{label}</Text>
    <Box mt={4} fw={700}>{children}</Box>
  </Paper>;
}

export function ActiveLoaAlert({ loa, title }: { loa: Row; title: string }) {
  return <Alert color="yellow" variant="light" icon={<LuCalendarClock />} title={title} mb="md">
    <Stack gap={4}>
      {loa.reason && <Text size="sm">{loa.reason}</Text>}
      <Text size="xs" c="dimmed">Until {date(loa.ends_at)}</Text>
    </Stack>
  </Alert>;
}

// ─────────── Profile ───────────
export function ProfilePage({ me }: { me: Row }) {
  const status = presenceOf(me);
  const statusLabel = presenceLabels[status] || presenceLabels.offline;
  const steamPath = `${MP}/steam`;

  return <>
    <PageHeader title="My Profile" subtitle="Your Phoenix Order member details synced from Discord." />

    <Paper p="lg" radius="md" mb="md">
      <Group gap="lg" wrap="wrap">
        <PresenceIndicator status={status} size={18} offset={12}>
          <Avatar src={me.avatar_url || null} size={96} radius="xl" alt={`${me.display_name || 'Member'}'s avatar`}>
            PO
          </Avatar>
        </PresenceIndicator>
        <Stack gap={6} miw={0}>
          <Title order={2}>{me.display_name}</Title>
          <Text size="sm" c="dimmed">
            @{me.username} · <Code>{me.discord_id}</Code>
          </Text>
          <Group gap="xs">
            {me.rank && <Badge variant="light">{me.rank.name}</Badge>}
            {me.is_staff && <Badge color="yellow" variant="light" leftSection={<LuZap />}>Staff</Badge>}
            {me.active_loa && <Badge color="blue" variant="light" leftSection={<LuCalendarClock />}>On LOA</Badge>}
          </Group>
        </Stack>
      </Group>
    </Paper>

    <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" mb="md">
      <Detail label="Joined">{dateShort(me.joined_at)}</Detail>
      <Detail label="Status">
        <Text span fw={700} c={presenceColors[status] || presenceColors.offline}>{statusLabel}</Text>
      </Detail>
      <Detail label="Steam ID">
        {me.steam_id64
          ? <Text span fw={700} className="u-word-break-break-all">{me.steam_id64}</Text>
          : <Anchor href={steamPath} onClick={linkHandler(steamPath)} fw={700}>Link your Steam account →</Anchor>}
      </Detail>
      <Detail label="Rank">{me.rank?.name || 'Unranked'}</Detail>
    </SimpleGrid>

    {me.active_loa && <ActiveLoaAlert loa={me.active_loa} title="You are currently on LOA" />}

    {me.is_staff && (
      <Button
        component="a"
        href="/command-center"
        variant="gradient"
        gradient={BRAND_GRADIENT}
        leftSection={<LuShieldCheck />}
      >
        Enter Staff Command Center
      </Button>
    )}
  </>;
}

// ─────────── Steam account ───────────
export function SteamPage({ me, onChanged }: { me: Row; onChanged: () => void }) {
  const [value, setValue] = useState('');
  const [preview, setPreview] = useState<Row>();
  const [busy, setBusy] = useState<'' | 'lookup' | 'link' | 'unlink'>('');

  const lookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !value.trim()) return;
    setBusy('lookup');
    setPreview(undefined);
    try {
      setPreview(await api('/member/steam/lookup', { method: 'POST', body: JSON.stringify({ steam: value }) }));
    } catch (err) {
      notify.error((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const link = async () => {
    if (!preview || busy) return;
    setBusy('link');
    try {
      await api('/member/steam', { method: 'PUT', body: JSON.stringify({ steam: preview.steam_id64 }) });
      notify.success('Steam account linked.');
      setValue('');
      setPreview(undefined);
      onChanged();
    } catch (err) {
      notify.error((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const unlink = async () => {
    if (busy) return;
    const ok = await confirmAction({
      title: 'Unlink Steam account?',
      message: 'Staff will no longer be able to match your in-game identity until you link an account again.',
      confirmLabel: 'Unlink',
      danger: true,
    });
    if (!ok) return;
    setBusy('unlink');
    try {
      await api('/member/steam', { method: 'DELETE' });
      notify.success('Steam account unlinked.');
      onChanged();
    } catch (err) {
      notify.error((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const profileHref = safeHttps(preview?.profile_url);

  return <>
    <PageHeader
      title="Steam Account"
      subtitle="Link your Steam account so staff can match your in-game identity to your Discord profile, for LOAs, blacklist checks and base access."
    />

    <Stack gap="md" maw={720}>
      <Paper p="md" radius="md">
        <Text size="xs" c="dimmed" tt="uppercase" className="u-letter-spacing-1px">Linked account</Text>
        {me.steam_id64
          ? <Group justify="space-between" mt={6} wrap="wrap">
            <Anchor
              href={`https://steamcommunity.com/profiles/${me.steam_id64}`}
              target="_blank"
              rel="noreferrer"
              fw={700}
              className="u-word-break-break-all"
            >
              {me.steam_id64}
            </Anchor>
            <Button variant="default" size="xs" loading={busy === 'unlink'} disabled={!!busy && busy !== 'unlink'} onClick={unlink}>
              Unlink
            </Button>
          </Group>
          : <Text mt={6} fw={700} c="dimmed">Not linked yet</Text>}
      </Paper>

      <Paper component="form" p="md" radius="md" onSubmit={lookup}>
        <Stack gap="sm">
          <TextInput
            required
            label={me.steam_id64 ? 'Link a different account' : 'Your SteamID64 or Steam profile link'}
            description={<>Open your Steam profile, copy the address from the browser or Steam client (<b>Copy Page URL</b>) and paste it here.</>}
            leftSection={<LuGamepad2 />}
            value={value}
            onChange={e => { setValue(e.currentTarget.value); setPreview(undefined); }}
            placeholder="76561198… or https://steamcommunity.com/id/yourname"
          />
          <Group>
            <Button type="submit" variant="default" loading={busy === 'lookup'} disabled={!!busy && busy !== 'lookup'}>
              Find account
            </Button>
          </Group>
        </Stack>
      </Paper>

      {preview && (
        <Paper p="md" radius="md">
          <Group justify="space-between" wrap="wrap" gap="md">
            <Group gap="sm" wrap="nowrap" miw={0}>
              <Avatar src={preview.avatar_url || null} size={56} radius="md" alt={`${preview.persona_name || 'Steam account'} avatar`}>
                S
              </Avatar>
              <Box miw={0}>
                <Text fw={700} truncate>{preview.persona_name || 'Steam account'}</Text>
                <Text size="xs" c="dimmed">
                  {preview.steam_id64}
                  {profileHref && <>
                    {' · '}
                    <Anchor href={profileHref} target="_blank" rel="noreferrer" size="xs">
                      open profile <LuExternalLink className="u-vertical-align-middle" />
                    </Anchor>
                  </>}
                </Text>
              </Box>
            </Group>
            <Button loading={busy === 'link'} disabled={!!busy && busy !== 'link'} onClick={link}>
              This is me, link it
            </Button>
          </Group>
        </Paper>
      )}
    </Stack>
  </>;
}
