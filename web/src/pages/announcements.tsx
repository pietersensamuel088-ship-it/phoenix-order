import React, { useEffect, useState } from 'react';
import { Badge, Button, Code, Group, Paper, Stack, Text, TextInput, Textarea, Title } from '@mantine/core';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';
import { date } from '../lib/format';
import { EmptyState, FormModal, PageHeader as Header } from '../components/common/blocks';
import { MeetingEditor, emptyMeeting, meetingText } from '../components/meeting/meeting';
import { DiscordTarget, reportDiscord, useDiscordTarget } from '../components/discord/discord';

export function AnnouncementsPage({ members, ranks }: { members: Row[]; ranks: Row[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [view, setView] = useState<{ mode: 'list' } | { mode: 'meeting'; row?: Row }>({ mode: 'list' });
  const [general, setGeneral] = useState<Row>();
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | number>();

  const load = () => api('/admin/announcements')
    .then(setRows)
    .catch((error: any) => notify.error(`Could not load announcements: ${error.message}`));
  useEffect(() => { load(); }, []);
  const target = useDiscordTarget('po_post_to_general');

  const saveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!general || saving) return;
    setSaving(true);
    try {
      const result = await api(general.id ? `/announcements/${general.id}` : '/announcements', {
        method: general.id ? 'PATCH' : 'POST',
        body: JSON.stringify({ title: general.title, body: general.body, published: true, kind: 'general', ...target.payload }),
      });
      notify.success(general.id ? 'Announcement saved.' : 'Announcement published.');
      reportDiscord(result?.discord);
      setGeneral(undefined);
      load();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: Row) => {
    if (deleting !== undefined) return;
    if (!await confirmAction({ title: `Delete "${row.title}"?`, message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true })) return;
    setDeleting(row.id);
    try {
      await api(`/announcements/${row.id}`, { method: 'DELETE' });
      notify.success('Announcement deleted.');
      load();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setDeleting(undefined);
    }
  };

  // Opening the editor loads who this announcement pings (nobody for a new one).
  const openGeneral = (row: Row) => { target.setMentions(row.mentions); setGeneral(row); };
  const edit = (row: Row) => row.kind === 'meeting' ? setView({ mode: 'meeting', row }) : openGeneral(row);
  const copyForDiscord = (row: Row) => navigator.clipboard.writeText(row.body).then(
    () => notify.success('Copied with @mentions. Paste it in Discord.'),
    () => notify.error('Could not copy to the clipboard.'),
  );

  if (view.mode === 'meeting') return <>
    <Header
      title={view.row ? 'Edit meeting notes' : 'Meeting notes'}
      subtitle="Pre-filled with this week's promotions, demotions, kicks, and giveaway winners. Adjust anything before publishing."
    />
    <MeetingEditor
      initial={view.row}
      members={members}
      ranks={ranks}
      onClose={() => setView({ mode: 'list' })}
      onSaved={() => { setView({ mode: 'list' }); load(); }}
    />
  </>;

  return <>
    <Header
      title="Announcements"
      subtitle="Publish announcements and prepare weekly meeting notes."
      actions={<>
        <Button onClick={() => setView({ mode: 'meeting' })}>+ Meeting notes</Button>
        <Button variant="default" onClick={() => openGeneral({ title: '', body: '' })}>+ Announcement</Button>
      </>}
    />
    {rows.length
      ? <Stack gap="md">
          {rows.map(r => <Paper key={r.id} p="md" radius="md">
            <Stack gap="sm">
              <div>
                <Title order={4}>{r.title}</Title>
                <Group gap="xs" mt={4}>
                  <Badge variant="light" color={r.kind === 'meeting' ? 'ember' : 'gray'}>{r.kind === 'meeting' ? 'Meeting notes' : 'Announcement'}</Badge>
                  <Text size="xs" c="dimmed">
                    {r.published ? `Published ${date(r.published_at)}` : 'Draft'}
                    {r.posted_to?.length ? ` · Discord: ${r.posted_to.map((p: Row) => p.name).join(', ')}` : ''}
                  </Text>
                </Group>
              </div>
              <Code block style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {r.kind === 'meeting' && r.details ? meetingText(r.title, { ...emptyMeeting(), ...r.details }) : r.body}
              </Code>
              <Group gap="xs">
                <Button size="xs" variant="default" onClick={() => edit(r)}>Edit</Button>
                {r.kind === 'meeting' && <Button size="xs" variant="default" onClick={() => copyForDiscord(r)}>Copy for Discord</Button>}
                <Button
                  size="xs"
                  color="red"
                  loading={deleting === r.id}
                  disabled={deleting !== undefined && deleting !== r.id}
                  onClick={() => remove(r)}
                >
                  Delete
                </Button>
              </Group>
            </Stack>
          </Paper>)}
        </Stack>
      : <EmptyState title="No announcements yet">Start with this week's meeting notes: they are pre-filled from the bot's activity.</EmptyState>}

    {general && <FormModal title={general.id ? 'Edit announcement' : 'New announcement'} close={() => setGeneral(undefined)}>
      <form onSubmit={saveGeneral}>
        <Stack gap="md">
          <TextInput
            label="Title"
            required
            data-autofocus
            minLength={3}
            value={general.title}
            onChange={e => { const title = e.currentTarget.value; setGeneral(old => old && { ...old, title }); }}
          />
          <Textarea
            label="Content"
            required
            minLength={3}
            autosize
            minRows={6}
            value={general.body}
            onChange={e => { const body = e.currentTarget.value; setGeneral(old => old && { ...old, body }); }}
          />
          <DiscordTarget target={target} />
          <Group gap="xs">
            <Button type="submit" loading={saving}>
              {general.id ? 'Save announcement' : 'Publish announcement'}{target.postTo ? ' + post' : ''}
            </Button>
            <Button variant="default" onClick={() => setGeneral(undefined)} disabled={saving}>Cancel</Button>
          </Group>
        </Stack>
      </form>
    </FormModal>}
  </>;
}
