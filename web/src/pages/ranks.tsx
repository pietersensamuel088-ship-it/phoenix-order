import React, { useState } from 'react';
import { Badge, Button, Checkbox, Code, Group, NumberInput, Paper, Stack, Switch, Table, Text, Title } from '@mantine/core';
import { api, Row } from '../lib/api';
import { notify } from '../app/ui';
import { Select } from '../components/common/select';
import { roleColor } from '../lib/format';
import { PageHeader as Header } from '../components/common/blocks';

const PERMISSIONS = ['admin', 'mutiny.staff', 'members.read', 'members.rank', 'blacklist.manage', 'loa.read', 'loa.manage', 'audit.read', 'meetings.manage'];

export function RanksPage({ ranks, roles, canEdit, reload }: { ranks: Row[]; roles: Row[]; canEdit: boolean; reload: () => void }) {
  const [editing, setEditing] = useState<Row>();
  const [busy, setBusy] = useState(false);
  const unranked = roles.filter(r => !r.is_rank && !r.managed);

  const open = (rank: Row) => setEditing({
    role_id: rank.role_id,
    name: rank.name,
    position: rank.position,
    staff_access: rank.staff_access,
    permissions: rank.permissions || [],
    active: rank.active,
    isNew: false,
  });

  const openNew = (roleId: string) => {
    const role = roles.find(r => r.role_id === roleId);
    if (role) setEditing({ role_id: role.role_id, name: role.name, position: '', staff_access: false, permissions: [], active: true, isNew: true });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || busy) return;
    setBusy(true);
    try {
      await api(`/ranks/${editing.role_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          discord_role_id: editing.role_id,
          name: editing.name,
          position: Number(editing.position),
          staff_access: editing.staff_access,
          permissions: editing.permissions,
          active: editing.active,
        }),
      });
      setEditing(undefined);
      reload();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const columns = ['Name', 'Position', 'Staff access', 'Permissions', 'Source', 'Status', ...(canEdit ? ['Actions'] : [])];

  return (
    <>
      <Header
        title="Phoenix Order rank hierarchy"
        subtitle="Ranks named with 『I, 『II… are synced from Discord automatically. Changes made here are never overwritten by the sync."
      />

      {canEdit && (
        <Group mb="md">
          <Select
            w={360}
            aria-label="Make a Discord role a rank"
            value=""
            onChange={openNew}
            placeholder="+ Make a Discord role a rank…"
            searchPlaceholder="Search Discord roles…"
            options={unranked.map(r => ({ value: r.role_id, label: r.name, color: roleColor(r.color) }))}
          />
        </Group>
      )}

      {editing && (
        <Paper component="form" onSubmit={save} p="md" radius="md" mb="lg">
          <Stack gap="sm">
            <Title order={4}>{editing.isNew ? 'New rank' : 'Editing'} · {editing.name}</Title>
            <NumberInput
              label="Position"
              description="Higher number means more authority"
              required
              min={0}
              max={10000}
              allowDecimal={false}
              value={editing.position}
              onChange={value => setEditing({ ...editing, position: value })}
              maw={240}
            />
            <Switch
              label="Staff access to the Command Center"
              checked={!!editing.staff_access}
              onChange={e => setEditing({ ...editing, staff_access: e.currentTarget.checked })}
            />
            <Switch
              label="Active"
              checked={!!editing.active}
              onChange={e => setEditing({ ...editing, active: e.currentTarget.checked })}
            />
            <Checkbox.Group
              label="Permissions"
              value={editing.permissions}
              onChange={permissions => setEditing({ ...editing, permissions })}
            >
              <Group gap="md" mt="xs">
                {PERMISSIONS.map(p => <Checkbox key={p} value={p} label={p} />)}
              </Group>
            </Checkbox.Group>
            <Group gap="xs">
              <Button type="submit" loading={busy}>Save rank</Button>
              <Button type="button" variant="default" onClick={() => setEditing(undefined)}>Cancel</Button>
            </Group>
          </Stack>
        </Paper>
      )}

      <Table.ScrollContainer minWidth={800}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              {columns.map(c => (
                <Table.Th key={c}>{c === 'Actions' ? <Text component="span" size="sm" fw={700} style={{ visibility: 'hidden' }}>{c}</Text> : c}</Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {ranks.map(r => (
              <Table.Tr key={r.role_id}>
                <Table.Td>
                  <Text size="sm" fw={700}>{r.name}</Text>
                  <Text size="xs" c="dimmed" ff="monospace">{r.role_id}</Text>
                </Table.Td>
                <Table.Td>{r.position}</Table.Td>
                <Table.Td>{r.staff_access ? 'Yes' : 'No'}</Table.Td>
                <Table.Td>
                  {(r.permissions || []).length ? (
                    <Group gap={4}>
                      {r.permissions.map((p: string) => <Code key={p}>{p}</Code>)}
                    </Group>
                  ) : '—'}
                </Table.Td>
                <Table.Td>{r.auto ? 'Discord sync' : 'Manual'}</Table.Td>
                <Table.Td>
                  <Badge variant="light" color={r.active ? 'teal' : 'gray'}>{r.active ? 'Active' : 'Inactive'}</Badge>
                </Table.Td>
                {canEdit && (
                  <Table.Td>
                    <Button size="xs" variant="default" onClick={() => open(r)}>Edit</Button>
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </>
  );
}
