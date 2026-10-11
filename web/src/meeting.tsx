import React, { useEffect, useMemo, useState } from 'react';
import { ActionIcon, Badge, Button, Code, Grid, Group, Paper, Stack, Text, TextInput, Textarea, Title, Tooltip } from '@mantine/core';
import { LuX } from 'react-icons/lu';
import { api, Row } from './lib/api';
import { Select } from './components/common/select';
import { confirmAction, notify } from './app/ui';
import { DiscordTarget, reportDiscord, useDiscordTarget } from './components/discord/discord';

// Meeting notes: a structured announcement pre-filled with what happened this week.
// *_id fields hold Discord IDs (members, rank roles); the names stay for display and for typed-in values.
type Change = { member: string; member_id?: string; from: string; from_id?: string; to: string; to_id?: string; auto?: boolean };
type Kick = { member: string; member_id?: string; reason: string; auto?: boolean };
type Giveaway = { prize: string; winner: string; winner_id?: string; auto?: boolean };
export type MeetingDetails = { week_start: string; promotions: Change[]; demotions: Change[]; transfers: Change[]; kicks: Kick[]; giveaways: Giveaway[]; notes: string };

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mondayOf = (d = new Date()) => {
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
};
/** A "YYYY-MM-DD" week start that parses to a real date (an emptied date input gives ''). */
const isValidDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(new Date(`${value}T00:00:00`).getTime());
const longDay = (value: string) => isValidDay(value)
  ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
  : '(no date set)';
export const emptyMeeting = (): MeetingDetails => ({ week_start: isoDay(mondayOf()), promotions: [], demotions: [], transfers: [], kicks: [], giveaways: [], notes: '' });

/** Meeting text. With `mentions`, members and ranks become Discord mentions (<@id>, <@&id>); that version is the stored body. */
export function meetingText(title: string, d: MeetingDetails, mentions = false) {
  const user = (name: string, id?: string) => mentions && id ? `<@${id}>` : name;
  const role = (name: string, id?: string) => mentions && id ? `<@&${id}>` : name || '?';
  const lines = [`**📋 ${title}**`, `Week of ${longDay(d.week_start)}`];
  const section = (heading: string, rows: string[]) => { if (rows.length) lines.push('', `**${heading}**`, ...rows.map(row => `• ${row}`)); };
  const change = (r: Change) => `${user(r.member, r.member_id)} — ${role(r.from, r.from_id)} → ${role(r.to, r.to_id)}`;
  section('⬆️ Promotions', d.promotions.filter(r => r.member).map(change));
  section('⬇️ Demotions', d.demotions.filter(r => r.member).map(change));
  section('🔁 Transfers', d.transfers.filter(r => r.member).map(r => `${user(r.member, r.member_id)} — ${r.from || '?'} → ${r.to || '?'}`));
  section('🚪 Kicks', d.kicks.filter(r => r.member).map(r => r.reason ? `${user(r.member, r.member_id)} — ${r.reason}` : user(r.member, r.member_id)));
  section('🎉 Giveaways', d.giveaways.filter(r => r.prize || r.winner).map(r => `${r.prize || 'Giveaway'} — winner: ${r.winner ? user(r.winner, r.winner_id) : 'TBD'}`));
  if (d.notes.trim()) lines.push('', '**📝 General notes**', d.notes.trim());
  return lines.join('\n');
}

function fromPrefill(data: Row): Pick<MeetingDetails, 'promotions' | 'demotions' | 'kicks' | 'giveaways'> {
  const change = (r: Row): Change => ({ member: r.member, member_id: r.member_id, from: r.from, from_id: r.from_id, to: r.to, to_id: r.to_id, auto: true });
  return {
    promotions: data.promotions.map(change),
    demotions: data.demotions.map(change),
    kicks: data.kicks.map((r: Row) => ({ member: r.member, member_id: r.member_id, reason: r.reason, auto: true })),
    giveaways: data.giveaways.flatMap((w: Row) => w.winners.map((winner: string) => ({ prize: w.prize || w.title, winner, auto: true }))),
  };
}

/** publish: publish (or keep published) · draft: save unpublished (only before first publish) · unpublish: explicit, confirmed. */
type SaveMode = 'publish' | 'draft' | 'unpublish';
type ListKey = 'promotions' | 'demotions' | 'transfers' | 'kicks' | 'giveaways';

export function MeetingEditor({ initial, members, ranks, onClose, onSaved }: { initial?: Row; members: Row[]; ranks: Row[]; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(initial?.title || `Gang Meeting · ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`);
  const [d, setD] = useState<MeetingDetails>(initial?.details ? { ...emptyMeeting(), ...initial.details } : emptyMeeting());
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<SaveMode>();
  const target = useDiscordTarget('po_post_to_meeting', initial?.mentions);
  const wasPublished = Boolean(initial?.published);
  const weekValid = isValidDay(d.week_start);
  // Options carry Discord IDs; anything typed that is not in the list is kept as plain text.
  const memberOptions = useMemo(() => members.map(m => ({ value: m.discord_id, label: m.display_name, hint: `@${m.username}` })), [members]);
  const rankOptions = useMemo(() => [...ranks]
    .filter(r => r.active !== false)
    .sort((a, b) => b.position - a.position)
    .map(r => ({ value: r.role_id, label: r.name })), [ranks]);
  const pickMember = (value: string) => {
    const m = members.find(x => x.discord_id === value);
    return m ? { member: m.display_name, member_id: m.discord_id } : { member: value, member_id: '' };
  };
  const pickRank = (field: 'from' | 'to', value: string) => {
    const r = ranks.find(x => x.role_id === value);
    return r ? { [field]: r.name, [`${field}_id`]: r.role_id } : { [field]: value, [`${field}_id`]: '' };
  };
  const text = meetingText(title, d);

  // Pull this week's activity; auto rows are replaced, rows added by hand are kept.
  const prefill = async (week = d.week_start, quiet = false) => {
    if (!isValidDay(week)) {
      if (!quiet) notify.error('Pick the week start date first.');
      return;
    }
    setLoading(true);
    try {
      const data = await api(`/meeting-notes/prefill?since=${encodeURIComponent(new Date(`${week}T00:00:00`).toISOString())}`);
      const auto = fromPrefill(data);
      setD(old => ({
        ...old,
        week_start: week,
        promotions: [...auto.promotions, ...old.promotions.filter(r => !r.auto)],
        demotions: [...auto.demotions, ...old.demotions.filter(r => !r.auto)],
        kicks: [...auto.kicks, ...old.kicks.filter(r => !r.auto)],
        giveaways: [...auto.giveaways, ...old.giveaways.filter(r => !r.auto)],
      }));
      const found = auto.promotions.length + auto.demotions.length + auto.kicks.length + auto.giveaways.length;
      if (!quiet) notify.info(found
        ? `Filled ${found} item${found === 1 ? '' : 's'} from activity since ${longDay(week)}.`
        : `No promotions, demotions, kicks, or giveaways since ${longDay(week)}.`);
    } catch (e: any) {
      notify.error(e.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { if (!initial) prefill(d.week_start, true); }, []);

  const update = (key: ListKey, index: number, patch: Row) => setD(old => ({ ...old, [key]: (old[key] as Row[]).map((row, i) => i === index ? { ...row, ...patch, auto: false } : row) }));
  const remove = (key: ListKey, index: number) => setD(old => ({ ...old, [key]: (old[key] as Row[]).filter((_, i) => i !== index) }));
  const add = (key: ListKey, row: Row) => setD(old => ({ ...old, [key]: [...(old[key] as Row[]), row] }));
  const currentRank = (memberId: string) => {
    const rank = members.find(m => m.discord_id === memberId)?.rank;
    return rank ? { from: rank.name, from_id: rank.role_id } : {};
  };
  const pendingRankChanges = (details: MeetingDetails) => [...details.promotions, ...details.demotions]
    .filter(r => r.member_id && r.to_id && !members.find(m => m.discord_id === r.member_id)?.roles?.includes(r.to_id)).length;

  const save = async (mode: SaveMode) => {
    if (busy) return;
    if (title.trim().length < 3) return notify.error('Give the meeting notes a title.');
    if (!weekValid) return notify.error('Set the week start date.');
    const published = mode === 'publish';
    const changes = pendingRankChanges(d);
    if (published && !await confirmAction({
      title: 'Publish these meeting notes?',
      message: changes
        ? `${changes} member${changes === 1 ? '' : 's'} will get their new rank on Discord: the bot removes the old rank role and adds the new one.\nMembers who already hold their rank are skipped.`
        : 'They appear as a published announcement. Every listed rank change is already applied on Discord.',
      confirmLabel: changes ? `Publish & apply ${changes} rank change${changes === 1 ? '' : 's'}` : 'Publish',
      danger: changes > 0,
    })) return;
    if (mode === 'unpublish' && !await confirmAction({
      title: 'Unpublish these meeting notes?',
      message: 'They go back to being a draft on the website. Anything already posted in Discord stays there.',
      confirmLabel: 'Unpublish',
      danger: true,
    })) return;
    setBusy(mode);
    try {
      const details = {
        ...d,
        ...Object.fromEntries((['promotions', 'demotions', 'transfers', 'kicks', 'giveaways'] as ListKey[]).map(k => [
          k,
          (d[k] as Row[]).filter(r => Object.entries(r).some(([key, v]) => key !== 'auto' && String(v || '').trim())),
        ])),
      };
      const result = await api(initial ? `/announcements/${initial.id}` : '/announcements', {
        method: initial ? 'PATCH' : 'POST',
        body: JSON.stringify({
          title,
          body: meetingText(title, details as MeetingDetails, true),
          published,
          kind: 'meeting',
          details,
          ...(published ? target.payload : { mentions: target.payload.mentions }),
        }),
      });
      notify.success(published ? 'Meeting notes published.' : mode === 'unpublish' ? 'Meeting notes unpublished.' : 'Meeting notes saved as draft.');
      const rankChanges = result?.rank_changes;
      if (rankChanges?.queued) notify.success(`${rankChanges.queued} rank change${rankChanges.queued === 1 ? '' : 's'} queued for the bot.`);
      rankChanges?.failed?.forEach((reason: string) => notify.error(`Rank not applied: ${reason}`));
      reportDiscord(result?.discord);
      onSaved();
    } catch (e: any) {
      notify.error(e.message);
    } finally {
      setBusy(undefined);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(meetingText(title, d, true));
      notify.success('Copied with @mentions. Paste it in Discord.');
    } catch {
      notify.error('Could not copy to the clipboard.');
    }
  };
  const otherBusy = (mode: SaveMode) => Boolean(busy) && busy !== mode;

  const changeRows = (key: 'promotions' | 'demotions' | 'transfers', label: string, rankFields: boolean) => <MeetingSection
    title={label}
    count={d[key].length}
    onAdd={() => add(key, { member: '', from: '', to: '' })}
  >
    {d[key].map((row, i) => <Group key={i} gap="xs" wrap="wrap" align="center">
      <Select
        w={200}
        aria-label={`${label} ${i + 1}: member`}
        allowCustom
        value={row.member_id || row.member}
        onChange={value => {
          const picked = pickMember(value);
          update(key, i, { ...picked, ...(rankFields && !row.from && picked.member_id ? currentRank(picked.member_id) : {}) });
        }}
        placeholder="Member"
        searchPlaceholder="Search members…"
        options={memberOptions}
      />
      {rankFields
        ? <Select
            w={160}
            aria-label={`${label} ${i + 1}: from rank`}
            allowCustom
            value={row.from_id || row.from}
            onChange={value => update(key, i, pickRank('from', value))}
            placeholder="From rank"
            options={rankOptions}
          />
        : <TextInput
            w={160}
            aria-label={`${label} ${i + 1}: from`}
            value={row.from}
            onChange={e => update(key, i, { from: e.currentTarget.value })}
            placeholder="From"
          />}
      <Text c="dimmed" aria-hidden>→</Text>
      {rankFields
        ? <Select
            w={160}
            aria-label={`${label} ${i + 1}: to rank`}
            allowCustom
            value={row.to_id || row.to}
            onChange={value => update(key, i, pickRank('to', value))}
            placeholder="To rank"
            options={rankOptions}
          />
        : <TextInput
            w={160}
            aria-label={`${label} ${i + 1}: to`}
            value={row.to}
            onChange={e => update(key, i, { to: e.currentTarget.value })}
            placeholder="To"
          />}
      <RowEnd auto={row.auto} onRemove={() => remove(key, i)} />
    </Group>)}
  </MeetingSection>;

  return <Grid gap="lg">
    <Grid.Col span={{ base: 12, lg: 7 }}>
      <Stack gap="md">
        <Paper p="md" radius="md">
          <Group align="flex-start" gap="sm" wrap="wrap">
            <TextInput flex={1} miw={220} label="Title" value={title} onChange={e => setTitle(e.currentTarget.value)} maxLength={200} />
            <TextInput
              label="Week starting"
              type="date"
              required
              value={d.week_start}
              onChange={e => { const week_start = e.currentTarget.value; setD(old => ({ ...old, week_start })); }}
              error={weekValid ? undefined : 'Pick a date'}
            />
            <Button
              mt={25}
              variant="default"
              onClick={() => prefill()}
              loading={loading}
              disabled={!weekValid}
              title="Replace the auto rows with activity since the week start"
            >
              ⟳ Fill from activity
            </Button>
          </Group>
        </Paper>
        {changeRows('promotions', '⬆️ Promotions', true)}
        {changeRows('demotions', '⬇️ Demotions', true)}
        {changeRows('transfers', '🔁 Transfers', false)}
        <MeetingSection title="🚪 Kicks" count={d.kicks.length} onAdd={() => add('kicks', { member: '', reason: '' })}>
          {d.kicks.map((row, i) => <Group key={i} gap="xs" wrap="wrap" align="center">
            <Select
              w={200}
              aria-label={`Kick ${i + 1}: member`}
              allowCustom
              value={row.member_id || row.member}
              onChange={value => update('kicks', i, pickMember(value))}
              placeholder="Member"
              searchPlaceholder="Search members, or type a name…"
              options={memberOptions}
            />
            <TextInput
              flex={1}
              miw={180}
              aria-label={`Kick ${i + 1}: reason`}
              value={row.reason}
              onChange={e => update('kicks', i, { reason: e.currentTarget.value })}
              placeholder="Reason"
            />
            <RowEnd auto={row.auto} onRemove={() => remove('kicks', i)} />
          </Group>)}
        </MeetingSection>
        <MeetingSection title="🎉 Giveaways" count={d.giveaways.length} onAdd={() => add('giveaways', { prize: '', winner: '' })}>
          {d.giveaways.map((row, i) => <Group key={i} gap="xs" wrap="wrap" align="center">
            <TextInput
              flex={1}
              miw={180}
              aria-label={`Giveaway ${i + 1}: prize`}
              value={row.prize}
              onChange={e => update('giveaways', i, { prize: e.currentTarget.value })}
              placeholder="Prize or giveaway"
            />
            <Select
              w={200}
              aria-label={`Giveaway ${i + 1}: winner`}
              allowCustom
              value={row.winner_id || row.winner}
              onChange={value => {
                const picked = pickMember(value);
                update('giveaways', i, { winner: picked.member, winner_id: picked.member_id });
              }}
              placeholder="Winner"
              searchPlaceholder="Search members…"
              options={memberOptions}
            />
            <RowEnd auto={row.auto} onRemove={() => remove('giveaways', i)} />
          </Group>)}
        </MeetingSection>
        <Paper p="md" radius="md">
          <Textarea
            label="📝 General notes"
            value={d.notes}
            onChange={e => { const notes = e.currentTarget.value; setD(old => ({ ...old, notes })); }}
            placeholder="Anything else discussed in the meeting…"
            autosize
            minRows={4}
          />
        </Paper>
      </Stack>
    </Grid.Col>
    <Grid.Col span={{ base: 12, lg: 5 }}>
      <Paper p="md" radius="md" pos="sticky" top={16}>
        <Stack gap="md">
          <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
            <div>
              <Title order={4}>Preview</Title>
              <Text size="xs" c="dimmed">Names become @mentions when copied or published</Text>
            </div>
            <Button variant="default" size="xs" onClick={copy}>Copy for Discord</Button>
          </Group>
          <Code block style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text}</Code>
          <DiscordTarget target={target} />
          <Group gap="xs">
            <Button loading={busy === 'publish'} disabled={otherBusy('publish')} onClick={() => save('publish')}>
              {wasPublished ? 'Save & keep published' : 'Publish'}{target.postTo ? ' + post' : ''}
            </Button>
            {wasPublished
              ? <Button variant="light" color="red" loading={busy === 'unpublish'} disabled={otherBusy('unpublish')} onClick={() => save('unpublish')}>
                  Unpublish
                </Button>
              : <Button variant="default" loading={busy === 'draft'} disabled={otherBusy('draft')} onClick={() => save('draft')}>
                  Save draft
                </Button>}
            <Button variant="subtle" color="gray" onClick={onClose}>Cancel</Button>
          </Group>
        </Stack>
      </Paper>
    </Grid.Col>
  </Grid>;
}

function MeetingSection({ title, count, onAdd, children }: { title: string; count: number; onAdd: () => void; children: React.ReactNode }) {
  return <Paper p="md" radius="md">
    <Stack gap="sm">
      <Group gap="xs">
        <Title order={4}>{title}</Title>
        <Badge variant="light">{count}</Badge>
        <Button variant="default" size="xs" ml="auto" onClick={onAdd}>+ Add</Button>
      </Group>
      {count ? children : <Text size="sm" c="dimmed">None this week.</Text>}
    </Stack>
  </Paper>;
}

function RowEnd({ auto, onRemove }: { auto?: boolean; onRemove: () => void }) {
  return <Group gap={6} wrap="nowrap">
    {auto && <Tooltip label="Filled from this week's activity">
      <Badge size="sm" variant="light" color="gray">auto</Badge>
    </Tooltip>}
    <ActionIcon variant="default" size="lg" onClick={onRemove} aria-label="Remove row"><LuX /></ActionIcon>
  </Group>;
}
