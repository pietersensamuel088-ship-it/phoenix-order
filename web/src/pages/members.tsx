import React, { useMemo, useState } from 'react';
import {
  Anchor, Avatar, Badge, Box, Button, Divider, Group, Modal, NumberInput, Paper, SimpleGrid, Stack, Text, TextInput, Textarea, Title, UnstyledButton,
} from '@mantine/core';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';
import { MultiSelect, Select } from '../components/common/select';
import { date, pretty, presenceColors, presenceLabels, presenceOf, roleColor } from '../lib/format';
import { EmptyState, PageHeader as Header } from '../components/common/blocks';
import { AUDIT_ACTION_MAP, formatAuditSummary } from './audit';

const statusLabel = (m: Row) => presenceLabels[presenceOf(m)];
const list = <T,>(value: T[] | undefined | null): T[] => (Array.isArray(value) ? value : []);
const steamProfileUrl = (steamId: string) => `https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}`;

/** Presence dot plus its text label, so status is never conveyed by colour alone. */
function Presence({ member }: { member: Row }) {
  const key = presenceOf(member);
  return (
    <Group gap={6} wrap="nowrap" component="span">
      <Box component="span" aria-hidden w={8} h={8} style={{ borderRadius: '50%', background: presenceColors[key] || presenceColors.offline, flex: '0 0 auto' }} />
      <span>{statusLabel(member)}</span>
    </Group>
  );
}

const STATUS_OPTIONS = [
  { value: 'online', label: 'Online', color: '#23a55a' },
  { value: 'idle', label: 'Idle', color: '#f0b232' },
  { value: 'dnd', label: 'Do not disturb', color: '#f23f43' },
  { value: 'offline', label: 'Offline', color: '#80848e' },
];
const SORT_OPTIONS = [
  { value: 'display_name', label: 'Sort: display name' },
  { value: 'username', label: 'Sort: username' },
  { value: 'joined_at', label: 'Sort: join date' },
];

export function MembersPage({ rows, ranks, onProfile }: { rows: Row[]; ranks: Row[]; onProfile: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [rank, setRank] = useState<string[]>([]);
  const [status, setStatus] = useState<string[]>([]);
  const [loa, setLoa] = useState<string[]>([]);
  const [blacklist, setBlacklist] = useState<string[]>([]);
  const [sort, setSort] = useState('display_name');

  const filtered = useMemo(() => {
    const any = (chosen: string[], value: string) => !chosen.length || chosen.includes(value);
    const q = query.toLowerCase();
    return rows
      .filter(m =>
        (!query || `${m.display_name} ${m.username} ${m.discord_id}`.toLowerCase().includes(q))
        && any(rank, m.rank?.role_id || 'none')
        && any(status, presenceOf(m))
        && any(loa, m.loa ? 'yes' : 'no')
        && any(blacklist, m.blacklisted ? 'yes' : 'no'))
      .sort((a, b) => String(a[sort] || '').localeCompare(String(b[sort] || '')));
  }, [rows, query, rank, status, loa, blacklist, sort]);

  return (
    <>
      <Header title="Members" subtitle="Search, filter, sort, and inspect the active Discord roster." />
      <Group gap="sm" mb="md" align="flex-end" wrap="wrap">
        <TextInput
          label="Search"
          placeholder="Search name, username, or ID"
          value={query}
          onChange={e => setQuery(e.currentTarget.value)}
          w={260}
        />
        <MultiSelect
          label="Rank"
          placeholder="All ranks"
          searchPlaceholder="Search ranks…"
          value={rank}
          onChange={setRank}
          w={200}
          options={[...ranks.filter(r => r.active !== false).map(r => ({ value: r.role_id, label: r.name })), { value: 'none', label: 'Unranked' }]}
        />
        <MultiSelect label="Status" placeholder="Any status" value={status} onChange={setStatus} options={STATUS_OPTIONS} w={180} />
        <MultiSelect
          label="LOA"
          placeholder="LOA: any"
          value={loa}
          onChange={setLoa}
          w={160}
          options={[{ value: 'yes', label: 'On LOA' }, { value: 'no', label: 'Not on LOA' }]}
        />
        <MultiSelect
          label="Blacklist"
          placeholder="Blacklist: any"
          value={blacklist}
          onChange={setBlacklist}
          w={180}
          options={[{ value: 'yes', label: 'Blacklisted' }, { value: 'no', label: 'Not blacklisted' }]}
        />
        <Select aria-label="Sort members" value={sort} onChange={setSort} options={SORT_OPTIONS} w={200} />
      </Group>

      {filtered.length ? (
        <Stack gap="xs" component="ul" p={0} m={0} style={{ listStyle: 'none' }}>
          {filtered.map(m => (
            <li key={m.discord_id}>
              <UnstyledButton
                w="100%"
                onClick={() => onProfile(m.discord_id)}
                aria-haspopup="dialog"
              >
                <Paper p="sm" radius="md">
                  <Group gap="md" wrap="nowrap" justify="space-between">
                    <Group gap="sm" wrap="nowrap" miw={0}>
                      <Avatar src={m.avatar_url || null} alt="" radius="xl" size={40} />
                      <Box miw={0}>
                        <Text size="sm" fw={700} truncate>{m.display_name}</Text>
                        <Text size="xs" c="dimmed" truncate>@{m.username} · {m.discord_id}</Text>
                      </Box>
                    </Group>
                    <Group gap="sm" wrap="wrap" justify="flex-end">
                      <Badge variant="light" color={m.rank ? 'ember' : 'gray'}>{m.rank?.name || 'Unranked'}</Badge>
                      <Text size="xs" c="dimmed" component="div">
                        <Group gap={6} wrap="nowrap">
                          <Presence member={m} />
                          <span>· {m.loa ? 'LOA' : 'Available'} · {m.blacklisted ? 'Blacklisted' : 'Clear'}</span>
                        </Group>
                      </Text>
                    </Group>
                  </Group>
                </Paper>
              </UnstyledButton>
            </li>
          ))}
        </Stack>
      ) : (
        <EmptyState title="No members found">No members match your search and filters.</EmptyState>
      )}
    </>
  );
}

type ActionMode = '' | 'promote' | 'demote' | 'blacklist' | 'loa' | 'temp';

type MemberActionsProps = {
  data: Row;
  ranks: Row[];
  can: (permission: string) => boolean;
  onDone: () => void;
  /** The acting staff member's own rank position; ranks at or above it are not offered (unless isAdmin). */
  actorPosition?: number | null;
  isAdmin?: boolean;
};

export function MemberActions({ data, ranks, can, onDone, actorPosition, isAdmin }: MemberActionsProps) {
  const m = data.member;
  const maxHours: number = data.temp_party_max_hours ?? 24;
  const activeLoa = list<Row>(data.loas).find(x => x.active);
  const [mode, setMode] = useState<ActionMode>('');
  const [busy, setBusy] = useState(false);
  const [rank, setRank] = useState('');
  const [reason, setReason] = useState('');
  const [steam, setSteam] = useState(m.steam_id64 || '');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [hours, setHours] = useState<number | string>(2);
  const temp = data.temp_party?.active ? data.temp_party : null;

  const current = m.rank?.position;
  const options = ranks.filter(r =>
    r.role_id !== m.rank?.role_id
    && (current == null || (mode === 'promote' ? r.position > current : r.position < current))
    && (isAdmin || typeof actorPosition !== 'number' || r.position < actorPosition));

  const choose = (next: ActionMode) => {
    setMode(mode === next ? '' : next);
    setRank('');
    setReason('');
  };

  const run = async (label: string, path: string, init: RequestInit, done: string) => {
    if (busy) return;
    const ok = await confirmAction({
      title: label,
      message: `Member: ${m.display_name}${reason ? `\nReason: ${reason}` : ''}`,
      confirmLabel: 'Confirm',
      danger: mode === 'blacklist' || mode === 'demote' || label.startsWith('End'),
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api(path, init);
      notify.success(done);
      setMode('');
      setReason('');
      onDone();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (mode === 'promote' || mode === 'demote') {
      const r = ranks.find(x => x.role_id === rank);
      if (!r) {
        notify.error('Select a rank first.');
        return;
      }
      return run(
        `${mode === 'promote' ? 'Elevate' : 'Demote'} from ${m.rank?.name || 'Unranked'} to ${r.name}?`,
        `/members/${m.discord_id}/${mode}`,
        { method: 'POST', body: JSON.stringify({ new_rank_role_id: rank, reason }) },
        `${mode === 'promote' ? 'Elevation' : 'Demotion'} queued for Discord verification.`,
      );
    }
    if (mode === 'blacklist') {
      return run(
        `Blacklist SteamID64 ${steam}?`,
        '/blacklists',
        { method: 'POST', body: JSON.stringify({ steam_id64: steam, in_game_name: m.display_name, reason }) },
        'Blacklist queued for Steam lookup and Discord logging.',
      );
    }
    if (mode === 'temp') {
      const h = Number(hours);
      if (!Number.isInteger(h) || h < 1 || h > maxHours) {
        notify.error(`Hours must be between 1 and ${maxHours}.`);
        return;
      }
      return run(
        `Grant temp party access for ${h}h?`,
        '/temp-party/grant',
        { method: 'POST', body: JSON.stringify({ member_id: m.discord_id, hours: h, reason }) },
        'Temp party grant queued for Discord.',
      );
    }
    if (mode === 'loa') {
      const start = new Date(startsAt), end = new Date(endsAt);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        notify.error('Enter a valid start and end date.');
        return;
      }
      if (end <= start) {
        notify.error('The LOA end must be after its start.');
        return;
      }
      return run(
        'Create LOA?',
        '/loas',
        { method: 'POST', body: JSON.stringify({ member_id: m.discord_id, reason, starts_at: start.toISOString(), ends_at: end.toISOString() }) },
        'LOA creation queued. The member role and Discord log will update after bot validation.',
      );
    }
  };

  const endLoa = () => activeLoa && run(
    `End the active LOA (until ${date(activeLoa.ends_at)})?`,
    `/loas/${activeLoa.id}`,
    { method: 'DELETE' },
    'LOA end queued.',
  );

  const revokeTemp = () => {
    if (!temp) return;
    const r = reason.trim() || 'Revoked by staff';
    if (r.length < 3) {
      notify.error('Reason must be at least 3 characters.');
      return;
    }
    return run(
      `End temp party membership (until ${date(temp.expires_at)})?`,
      '/temp-party/revoke',
      { method: 'POST', body: JSON.stringify({ member_id: m.discord_id, reason: r }) },
      'Temp party revoke queued.',
    );
  };

  const buttons = ([
    ['promote', '↑ Elevate', 'members.rank'],
    ['demote', '↓ Demote', 'members.rank'],
    ['blacklist', '⊘ Blacklist', 'blacklist.manage'],
    ['temp', '⏳ Temp party', 'members.rank'],
    ['loa', '◷ LOA', 'loa.manage'],
  ] as const).filter(([key, , permission]) => can(permission) && !(key === 'demote' && !m.rank) && !(key === 'temp' && (m.rank || temp)));

  const submitLabel = mode === 'promote' ? 'Confirm elevation' : mode === 'demote' ? 'Confirm demotion' : mode === 'blacklist' ? 'Add blacklist' : mode === 'temp' ? 'Grant temp party' : 'Create LOA';

  return (
    <Paper component="section" p="md" radius="md" aria-labelledby="member-actions-title">
      <Title order={4} tt="uppercase" mb="sm" id="member-actions-title">Staff actions</Title>
      {temp && can('members.rank') && (
        <Group gap="sm" mb="sm">
          <Text size="sm">Temp party until {date(temp.expires_at)}.</Text>
          <Button type="button" size="xs" color="red" loading={busy} onClick={revokeTemp}>Revoke now</Button>
        </Group>
      )}
      <Group gap="xs">
        {buttons.map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={mode === key ? 'filled' : 'default'}
            aria-pressed={mode === key}
            disabled={busy}
            onClick={() => choose(key)}
          >
            {label}
          </Button>
        ))}
      </Group>

      {mode && (
        <Stack component="form" onSubmit={submit} gap="sm" mt="md">
          {(mode === 'promote' || mode === 'demote') && (
            <Select
              label="New rank"
              required
              value={rank}
              onChange={setRank}
              disabled={!options.length}
              placeholder={options.length ? 'Select rank' : `No rank ${mode === 'promote' ? 'above' : 'below'} ${m.rank?.name || 'Unranked'} that you can assign`}
              searchPlaceholder="Search ranks…"
              options={options.map(r => ({ value: r.role_id, label: r.name }))}
            />
          )}
          {mode === 'blacklist' && (
            <TextInput
              label="SteamID64"
              required
              pattern="\d{17}"
              value={steam}
              onChange={e => setSteam(e.currentTarget.value)}
              placeholder="17-digit SteamID64"
            />
          )}
          {mode === 'temp' && (
            <NumberInput label="Hours" required min={1} max={maxHours} allowDecimal={false} value={hours} onChange={setHours} />
          )}
          {mode === 'loa' && activeLoa && (
            <Group gap="sm">
              <Text size="sm">On LOA until {date(activeLoa.ends_at)}.</Text>
              <Button type="button" size="xs" color="red" loading={busy} onClick={endLoa}>End LOA now</Button>
            </Group>
          )}
          {mode === 'loa' && (
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <TextInput label="Start" required type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.currentTarget.value)} />
              <TextInput label="End" required type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.currentTarget.value)} />
            </SimpleGrid>
          )}
          <Textarea label="Reason" required minLength={3} autosize minRows={2} value={reason} onChange={e => setReason(e.currentTarget.value)} />
          <Group>
            <Button type="submit" loading={busy} color={mode === 'blacklist' ? 'red' : undefined}>{submitLabel}</Button>
          </Group>
        </Stack>
      )}
    </Paper>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Box>
      <Text size="xs" c="dimmed" tt="uppercase" fw={700} style={{ letterSpacing: 1 }}>{label}</Text>
      <Box mt={4} fz="sm">{children}</Box>
    </Box>
  );
}

type ProfileModalProps = {
  data: Row;
  close: () => void;
  can: (permission: string) => boolean;
  ranks: Row[];
  onDone: () => void;
  actorPosition?: number | null;
  isAdmin?: boolean;
};

/** Always open while mounted: the parent renders it for /members/<id> and closes it by navigating away. */
/** One line of a member's history: the action's label and colour, plus the Discord roles involved as coloured badges. */
function HistoryEntry({ entry, lookup }: { entry: Row; lookup: Row }) {
  const meta = AUDIT_ACTION_MAP[entry.action] || { label: entry.action ? pretty(entry.action) : `Blacklist ${entry.id}`, icon: '≡' };
  const badge = (id: string, prefix = '') => {
    const role = lookup[id];
    return <Badge key={prefix + id} variant="outline" color={roleColor(role?.color) || '#80848e'} tt="none">{prefix}{role?.name || `Role ${id}`}</Badge>;
  };
  const added = list<string>(entry.roles_added), removed = list<string>(entry.roles_removed);
  const summary = entry.action ? formatAuditSummary(entry.action, entry.old, entry.new, entry.actor_id) : null;
  const detail = entry.action === 'role_change' ? '' : [...new Set([summary, entry.reason].filter(Boolean))].join(' · ');
  return (
    <Box>
      <Group justify="space-between" wrap="nowrap" gap="sm" align="flex-start">
        <Group gap={6} wrap="wrap">
          <Text size="sm" fw={700} c={meta.color} style={{ whiteSpace: 'nowrap' }}>{meta.icon} {meta.label}</Text>
          {entry.role_id && badge(entry.role_id)}
          {added.map(id => badge(id, '+ '))}
          {removed.map(id => badge(id, '− '))}
        </Group>
        <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{date(entry.at)}</Text>
      </Group>
      {detail && <Text size="xs" c="dimmed" mt={2}>{detail}</Text>}
    </Box>
  );
}

export function ProfileModal({ data, close, can, ranks, onDone, actorPosition, isAdmin }: ProfileModalProps) {
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkReason, setUnlinkReason] = useState('');
  const [unlinkBusy, setUnlinkBusy] = useState(false);
  const [gameBusy, setGameBusy] = useState(false);
  const m = data.member || {};
  const roles = list<Row>(m.roles);
  const loas = list<Row>(data.loas);
  const history = [...list<Row>(data.blacklists), ...list<Row>(data.history)];

  const unlinkSteam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unlinkBusy) return;
    setUnlinkBusy(true);
    try {
      await api(`/members/${m.discord_id}/steam/unlink`, { method: 'POST', body: JSON.stringify({ reason: unlinkReason }) });
      notify.success('Steam account unlinked. It is logged in the Steam unlink channel.');
      setUnlinking(false);
      setUnlinkReason('');
      onDone();
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setUnlinkBusy(false);
    }
  };

  const saveGameName = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (gameBusy) return;
    const v = String(new FormData(e.currentTarget).get('game_name') || '');
    setGameBusy(true);
    try {
      await api(`/members/${m.discord_id}/game-name`, { method: 'PUT', body: JSON.stringify({ game_name: v.trim() || null }) });
      notify.success('In-game name updated');
      onDone();
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setGameBusy(false);
    }
  };

  return (
    <Modal
      opened
      onClose={close}
      size="lg"
      title={<Title order={3} tt="uppercase">Member profile</Title>}
    >
      <Stack gap="lg">
        <Group gap="md" wrap="nowrap">
          <Avatar src={m.avatar_url || null} alt="" size={72} radius="xl" />
          <Box miw={0}>
            <Title order={2}>{m.display_name}</Title>
            <Text c="dimmed" size="sm">@{m.username} · {m.discord_id}</Text>
          </Box>
        </Group>

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <Field label="Rank">{m.rank?.name || 'Unranked'}</Field>
          <Field label="Joined">{date(m.joined_at)}</Field>
        </SimpleGrid>

        <Field label="SteamID64">
          {m.steam_id64 ? (
            <Group gap="sm">
              <Anchor href={steamProfileUrl(String(m.steam_id64))} target="_blank" rel="noreferrer" ff="monospace">{m.steam_id64}</Anchor>
              {can('members.rank') && !unlinking && (
                <Button size="xs" variant="default" onClick={() => setUnlinking(true)}>Unlink</Button>
              )}
            </Group>
          ) : 'Not linked'}
          {unlinking && (
            <Stack component="form" onSubmit={unlinkSteam} gap="xs" mt="sm">
              <Textarea
                label="Unlink reason"
                required
                data-autofocus
                autoFocus
                minLength={3}
                maxLength={1000}
                autosize
                minRows={2}
                value={unlinkReason}
                onChange={e => setUnlinkReason(e.currentTarget.value)}
                placeholder="Why is this Steam account being unlinked? (logged)"
              />
              <Group gap="xs">
                <Button type="submit" color="red" loading={unlinkBusy}>Unlink Steam account</Button>
                <Button type="button" variant="default" disabled={unlinkBusy} onClick={() => { setUnlinking(false); setUnlinkReason(''); }}>Cancel</Button>
              </Group>
            </Stack>
          )}
        </Field>

        <Field label="In-game name">
          {m.game_name || 'Not set'}
          {can('members.rank') && m.discord_id && (
            <form key={m.discord_id + (m.game_name || '')} onSubmit={saveGameName}>
              <Group gap="xs" mt="xs">
                <TextInput name="game_name" defaultValue={m.game_name || ''} maxLength={64} placeholder="e.g. Bob" style={{ flex: 1 }} />
                <Button type="submit" loading={gameBusy}>Save</Button>
              </Group>
            </form>
          )}
        </Field>

        <Field label="Discord roles">
          {roles.length ? (
            <Group gap={6}>
              {roles.map(r => (
                <Badge key={r.id} variant="outline" color={roleColor(r.color) || '#80848e'} tt="none">{r.name}</Badge>
              ))}
            </Group>
          ) : 'None'}
        </Field>

        {['members.rank', 'blacklist.manage', 'loa.manage'].some(can) && m.discord_id && (
          <MemberActions key={m.discord_id} data={data} ranks={ranks} can={can} onDone={onDone} actorPosition={actorPosition} isAdmin={isAdmin} />
        )}

        <Divider />
        <Box>
          <Title order={4} tt="uppercase" mb="xs">LOA history</Title>
          {loas.length ? (
            <Stack gap={4}>
              {loas.map((x, i) => <Text key={i} size="sm">{x.reason} · until {date(x.ends_at)}</Text>)}
            </Stack>
          ) : <Text size="sm" c="dimmed">None recorded.</Text>}
        </Box>
        <Box>
          <Title order={4} tt="uppercase" mb="xs">Blacklist and audit history</Title>
          {history.length ? (
            <Stack gap="sm">
              {history.map((x, i) => <HistoryEntry key={i} entry={x} lookup={data.role_lookup || {}} />)}
            </Stack>
          ) : <Text size="sm" c="dimmed">None recorded.</Text>}
        </Box>
      </Stack>
    </Modal>
  );
}
