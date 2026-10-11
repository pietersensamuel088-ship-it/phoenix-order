import { useEffect, useState } from 'react';
import { ActionIcon, Box, Button, Code, Group, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import { LuCircleHelp, LuCopy, LuDownload, LuKeyRound, LuTrash2, LuMinus, LuPlus, LuRotateCcw, LuSave, LuUserRound } from 'react-icons/lu';
import { FormModal } from '../common/blocks';
import { api, ApiError, errorMessage, isUnauthorized, Row } from '../../lib/api';
import { notify, confirmAction } from '../../app/ui';
import { SIT_BIND } from './engine';
import { adjustSits, loadGangNames, loadMySits, resetMySits, useAlerts } from './store';
import { copy } from './common';

// ─────────── In-game name ───────────

/** Raid kills are only kept when they involve whoever tripped a scanner or a gang member, known by these names. */
export function GameNameField({ me, onChanged }: { me: Row; onChanged: () => void }) {
  const [value, setValue] = useState<string>(me.game_name || '');
  const [busy, setBusy] = useState(false);
  const saved = (me.game_name || '') === value.trim();
  const save = async () => {
    setBusy(true);
    try {
      await api('/member/game-name', { method: 'PUT', body: JSON.stringify({ game_name: value.trim() || null }) });
      notify.success(value.trim() ? 'In-game name saved' : 'In-game name removed');
      loadGangNames();
      onChanged();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return <Group align="flex-end" gap="sm" wrap="nowrap">
    <TextInput
      className="u-flex-1"
      maw={360}
      label="Your in-game name"
      description="Exactly as it shows in the kill feed, so raid kills involving you are logged"
      placeholder="e.g. Lil Stick"
      leftSection={<LuUserRound />}
      value={value}
      maxLength={100}
      onChange={e => setValue(e.currentTarget.value)}
    />
    <Button variant="light" leftSection={<LuSave />} loading={busy} disabled={saved} onClick={save}>Save</Button>
  </Group>;
}

// ─────────── Mutiny Staff (sit counter + event logs) ───────────

export function MutinyStaffCard() {
  const sits = useAlerts().sits;
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => { loadMySits(); }, []);
  const reset = async () => {
    if (!await confirmAction({ title: 'Reset your sit counter?', message: 'Your count goes back to 0. It also resets by itself every Monday.', confirmLabel: 'Reset', danger: true })) return;
    try { await resetMySits(); notify.success('Sit counter reset'); } catch (e) { notify.error((e as Error).message); }
  };
  const adjust = async (delta: 1 | -1) => {
    try { await adjustSits(delta); } catch (e) { notify.error((e as Error).message); }
  };
  return <Paper p="sm" radius="md" h="100%" display="flex" className="u-flex-direction-column">
    <Group justify="space-between" align="center" mb="xs">
      <Title order={5}>Mutiny Staff</Title>
      <ActionIcon variant="subtle" size="sm" aria-label="Help" onClick={() => setHelpOpen(true)}><LuCircleHelp /></ActionIcon>
    </Group>
    <Stack align="center" justify="center" gap="xs" className="u-flex-1">
      <Group gap="sm" justify="center" wrap="nowrap">
        <ActionIcon variant="default" size={40} radius="md" aria-label="One sit less" onClick={() => adjust(-1)} disabled={!sits}><LuMinus size={20} /></ActionIcon>
        <Title order={2} ff="heading" fz={64} lh={1}>{sits}</Title>
        <ActionIcon variant="default" size={40} radius="md" aria-label="One sit more" onClick={() => adjust(1)}><LuPlus size={20} /></ActionIcon>
      </Group>
      <Text size="xs" c="dimmed" tt="uppercase" ta="center" className="u-letter-spacing-1px">sits this week</Text>
      <Button size="xs" variant="subtle" color="gray" leftSection={<LuRotateCcw />} onClick={reset} disabled={!sits}>Reset</Button>
    </Stack>
    {helpOpen && <FormModal title="Sit counter help" close={() => setHelpOpen(false)}>
      <Stack gap="xs">
        <Text size="sm" c="dimmed">Paste this once in your Garry's Mod console (open it with <Code>~</Code>), then press <b>F9</b> every time you take a sit.
          It only writes a note in your own console — nothing is sent in game — and the sit is added to your staff stats.</Text>
        <Group gap="xs" wrap="nowrap">
          <Code>{SIT_BIND}</Code>
          <Button size="xs" variant="light" leftSection={<LuCopy />} onClick={() => copy(SIT_BIND, 'Bind copied — paste it in the game console')}>Copy</Button>
        </Group>
        <Text size="xs" c="dimmed">Want another key? Change F9 in the command. Pressing twice within 20 seconds counts once.
          Only you can see your count; it restarts every Monday. Sits you press while this page is closed are counted the next time
          you connect console.log (as long as you haven't restarted the game since). Count off? Fix it with − and +.</Text>
      </Stack>
    </FormModal>}
  </Paper>;
}

// ─────────── Tray app pairing ───────────

export function TrayTokenCard() {
  const [hasToken, setHasToken] = useState(false);
  const [token, setToken] = useState<string | null>(null); // plaintext, only right after generating
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  useEffect(() => { api('/member/console-token').then(r => setHasToken(!!r?.has_token)).catch(() => {}); }, []);
  const fail = (e: unknown) => setError(isUnauthorized(e) ? 'Session expired — log in again.' : (e as Error).message || 'Network error');
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const generate = () => run(async () => {
    const r = await api('/member/console-token', { method: 'POST' });
    setToken(r.token); setHasToken(true); setRevoked(false);
  });
  const revoke = () => run(async () => {
    await api('/member/console-token', { method: 'DELETE' });
    setToken(null); setHasToken(false); setRevoked(true);
  });
  const download = () => run(async () => {
    // Probe first (1 byte) so errors show inline instead of raw JSON, then let the browser do the real download.
    const res = await fetch('/api/member/download-tray-app', { credentials: 'include', headers: { Range: 'bytes=0-0' } });
    if (!res.ok) {
      if (res.status === 404) throw new ApiError("The tray app isn't available on the server yet. Tell a staff member.", 404);
      if (res.status === 401) throw new ApiError('Session expired — log in again.', 401);
      throw new ApiError(errorMessage(await res.text(), res.status), res.status);
    }
    res.body?.cancel();
    const link = document.createElement('a');
    link.href = '/api/member/download-tray-app';
    link.download = 'tray-app.exe';
    link.click();
  });
  return <Box>
    <Group justify="space-between" wrap="wrap" gap="sm">
      <Box maw={640}>
        <Text fw={700}>Tray app token</Text>
        <Text size="sm" c="dimmed">Pair the Phoenix tray app with your account. The token is shown once — paste it into the app. Generating a new one revokes the old one.</Text>
      </Box>
      <Group gap="xs">
        <Button variant="light" color="orange" leftSection={<LuDownload />} loading={busy} onClick={download}>Download tray app</Button>
        <Button color="orange" leftSection={<LuKeyRound />} loading={busy} onClick={generate}>{hasToken ? 'Regenerate token' : 'Generate token'}</Button>
        {hasToken && <Button variant="light" color="red" leftSection={<LuTrash2 />} loading={busy} onClick={revoke}>Revoke</Button>}
      </Group>
    </Group>
    {token && <Group gap="xs" mt="xs" wrap="nowrap">
      <Code>{token}</Code>
      <Button size="xs" variant="light" leftSection={<LuCopy />} onClick={() => copy(token, 'Token copied')}>Copy</Button>
    </Group>}
    {!hasToken && !revoked && <Text size="xs" c="dimmed" mt="xs">No token</Text>}
    {revoked && <Text size="xs" c="dimmed" mt="xs">Token revoked</Text>}
    {hasToken && !token && <Text size="xs" c="dimmed" mt="xs">A token is active (it can't be shown again).</Text>}
    {error && <Text size="sm" c="red" mt="xs" role="alert">{error}</Text>}
  </Box>;
}
