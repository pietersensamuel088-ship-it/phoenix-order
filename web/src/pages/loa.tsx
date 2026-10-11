import React, { useState } from 'react';
import { Accordion, Badge, Button, Group, Paper, SimpleGrid, Stack, Table, Textarea, TextInput, Title, VisuallyHidden } from '@mantine/core';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';
import { Select } from '../components/common/select';
import { date, localDateTime } from '../lib/format';
import { EmptyState, FormModal, PageHeader as Header, Person } from '../components/common/blocks';

export function LOAPage({ rows, members, reload }: { rows: Row[]; members: Row[]; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [reason, setReason] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [editing, setEditing] = useState<Row>();
  const [saving, setSaving] = useState(false);
  const [ending, setEnding] = useState<string | number>();

  const close = () => {
    setOpen(false);
    setEditing(undefined);
    setMemberId('');
    setReason('');
    setStartsAt('');
    setEndsAt('');
  };
  const openAdd = () => { close(); setOpen(true); };
  const openEdit = (row: Row) => {
    setEditing(row);
    setMemberId(row.member_id);
    setReason(row.reason);
    setStartsAt(localDateTime(row.starts_at));
    setEndsAt(localDateTime(row.ends_at));
    setOpen(true);
  };

  const queue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!editing && !memberId) return notify.error('Select the member going on LOA.');
    const start = new Date(startsAt), end = new Date(endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return notify.error('Enter a valid start and end date.');
    if (end.getTime() <= start.getTime()) return notify.error('The LOA must end after it starts.');
    const payload = { reason, starts_at: start.toISOString(), ends_at: end.toISOString() };
    setSaving(true);
    try {
      if (editing) await api(`/loas/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/loas', { method: 'POST', body: JSON.stringify({ ...payload, member_id: memberId }) });
      notify.success(`LOA ${editing ? 'update' : 'creation'} queued. The member role and Discord log will update after bot validation.`);
      close();
      reload();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const end = async (row: Row) => {
    if (ending !== undefined) return;
    if (!await confirmAction({
      title: `End ${row.member?.display_name || row.member_id}'s LOA now?`,
      message: 'The LOA role is removed and the Discord log is updated.',
      confirmLabel: 'End LOA',
      danger: true,
    })) return;
    setEnding(row.id);
    try {
      await api(`/loas/${row.id}`, { method: 'DELETE' });
      notify.success('LOA end queued.');
      reload();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setEnding(undefined);
    }
  };

  const now = Date.now();
  const active = rows.filter(r => r.active).sort((a, b) => new Date(a.ends_at).getTime() - new Date(b.ends_at).getTime());
  const ended = rows.filter(r => !r.active);
  const remaining = (value: any) => {
    const ms = new Date(value).getTime() - now;
    if (ms <= 0) return 'Ending';
    const h = Math.floor(ms / 3600000), d = Math.floor(h / 24);
    return d ? `${d}d ${h % 24}h` : `${h}h ${Math.floor(ms / 60000) % 60}m`;
  };
  const memberCell = (row: Row) => <Person
    avatar={row.member?.avatar_url}
    name={row.member?.display_name || row.member_id}
    sub={`${row.reference ?? ''}${row.member?.steam_id64 ? ` · Steam ${row.member.steam_id64}` : ''}`}
  />;

  return <>
    <Header title="LOA" subtitle="Create, amend, or end leave records. Each change updates Discord and the audit channel." />
    <Stack gap="lg">
      <Paper p="md" radius="md">
        <Stack gap="md">
          <Group gap="xs">
            <Title order={3} tt="uppercase">Currently on LOA</Title>
            <Badge variant="light">{active.length}</Badge>
            <Button ml="auto" onClick={openAdd}>+ Add LOA</Button>
          </Group>
          {active.length
            ? <Table.ScrollContainer minWidth={820}>
                <Table>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Member</Table.Th>
                      <Table.Th>From</Table.Th>
                      <Table.Th>Until</Table.Th>
                      <Table.Th>Remaining</Table.Th>
                      <Table.Th>Reason</Table.Th>
                      <Table.Th><VisuallyHidden>Actions</VisuallyHidden></Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {active.map(row => <Table.Tr key={row.id}>
                      <Table.Td>{memberCell(row)}</Table.Td>
                      <Table.Td>{date(row.starts_at)}</Table.Td>
                      <Table.Td>{date(row.ends_at)}</Table.Td>
                      <Table.Td><Badge variant="light">{remaining(row.ends_at)}</Badge></Table.Td>
                      <Table.Td>{row.reason}</Table.Td>
                      <Table.Td>
                        <Group gap="xs" wrap="nowrap" justify="flex-end">
                          <Button size="xs" variant="default" onClick={() => openEdit(row)}>Edit</Button>
                          <Button
                            size="xs"
                            color="red"
                            loading={ending === row.id}
                            disabled={ending !== undefined && ending !== row.id}
                            onClick={() => end(row)}
                          >
                            End
                          </Button>
                        </Group>
                      </Table.Td>
                    </Table.Tr>)}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            : <EmptyState title="Nobody is on LOA right now">Leave requests from Discord or + Add LOA will appear here.</EmptyState>}
        </Stack>
      </Paper>

      {ended.length > 0 && <Accordion variant="contained" radius="md">
        <Accordion.Item value="history">
          <Accordion.Control>LOA history ({ended.length})</Accordion.Control>
          <Accordion.Panel>
            <Table.ScrollContainer minWidth={640}>
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Member</Table.Th>
                    <Table.Th>From</Table.Th>
                    <Table.Th>Until</Table.Th>
                    <Table.Th>Reason</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {ended.map(row => <Table.Tr key={row.id}>
                    <Table.Td>{memberCell(row)}</Table.Td>
                    <Table.Td>{date(row.starts_at)}</Table.Td>
                    <Table.Td>{date(row.ends_at)}</Table.Td>
                    <Table.Td>{row.reason}</Table.Td>
                  </Table.Tr>)}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>}
    </Stack>

    {open && <FormModal title={editing ? `Edit LOA · ${editing.member?.display_name || editing.member_id}` : 'Add LOA'} close={close}>
      <form onSubmit={queue}>
        <Stack gap="md">
          {!editing && <Select
            label="Member"
            required
            autoFocus
            value={memberId}
            onChange={setMemberId}
            placeholder="Select member"
            searchPlaceholder="Search name, username, or ID…"
            options={members.map(m => ({ value: m.discord_id, label: m.display_name, hint: `@${m.username} · ${m.discord_id}` }))}
          />}
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            <TextInput label="Start" required type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.currentTarget.value)} />
            <TextInput
              label="End"
              required
              type="datetime-local"
              min={startsAt || undefined}
              value={endsAt}
              onChange={e => setEndsAt(e.currentTarget.value)}
              error={startsAt && endsAt && endsAt <= startsAt ? 'Must be after the start' : undefined}
            />
          </SimpleGrid>
          <Textarea label="Reason" required minLength={3} autosize minRows={3} value={reason} onChange={e => setReason(e.currentTarget.value)} />
          <Group gap="xs">
            <Button type="submit" loading={saving}>{editing ? 'Save LOA changes' : 'Create LOA'}</Button>
            <Button variant="default" onClick={close} disabled={saving}>Cancel</Button>
          </Group>
        </Stack>
      </form>
    </FormModal>}
  </>;
}
