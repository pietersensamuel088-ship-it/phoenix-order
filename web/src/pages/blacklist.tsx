import React, { useEffect, useRef, useState } from 'react';
import { Accordion, Alert, Anchor, Badge, Button, Group, Paper, Stack, Table, Text, TextInput, Textarea, Title, Tooltip, VisuallyHidden } from '@mantine/core';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';
import { date } from '../lib/format';
import { EmptyState, FormModal, PageHeader as Header, Person } from '../components/common/blocks';

/** Steam profile link: the API's profile_url only when it is https, otherwise the canonical profile URL. */
const steamProfileUrl = (row: Row) => {
  const url = row.steam?.profile_url;
  return typeof url === 'string' && url.startsWith('https://') ? url : `https://steamcommunity.com/profiles/${encodeURIComponent(row.steam_id64)}`;
};

export function BlacklistPage({ rows, members = [], reload }: { rows: Row[]; members?: Row[]; reload: () => void }) {
  const [modal, setModal] = useState<'add' | 'edit'>();
  const [steam, setSteam] = useState('');
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState<Row>();
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const [syncing, setSyncing] = useState(false);
  // The Discord sync polls for up to two minutes; stop polling once the page is gone.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const close = () => {
    setModal(undefined);
    setEditing(undefined);
    setSteam('');
    setName('');
    setReason('');
  };
  const openAdd = () => { close(); setModal('add'); };
  const openEdit = (row: Row) => { setEditing(row); setReason(row.reason); setModal('edit'); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!await confirmAction({ title: `Blacklist SteamID64 ${steam}?`, message: `Reason: ${reason}`, confirmLabel: 'Add blacklist', danger: true })) return;
    setSaving(true);
    try {
      await api('/blacklists', { method: 'POST', body: JSON.stringify({ steam_id64: steam, in_game_name: name || null, reason }) });
      close();
      notify.success('Blacklist queued for Steam lookup and Discord logging.');
      reload();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const edit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !editing) return;
    if (!await confirmAction({ title: `Update reason for ${editing.id}?`, message: 'The Discord blacklist embed will be edited.', confirmLabel: 'Save reason' })) return;
    setSaving(true);
    try {
      await api(`/blacklists/${editing.id}`, { method: 'PUT', body: JSON.stringify({ reason }) });
      close();
      notify.success('Reason update queued. The Discord blacklist embed will be edited.');
      reload();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: Row) => {
    if (removing) return;
    if (!await confirmAction({ title: `Remove blacklist ${row.id}?`, message: 'The Discord embed will be marked removed.', confirmLabel: 'Remove', danger: true })) return;
    setRemoving(row.id);
    try {
      await api(`/blacklists/${row.id}`, { method: 'DELETE' });
      notify.success('Removal queued.');
      reload();
    } catch (error: any) {
      notify.error(error.message);
    } finally {
      setRemoving(undefined);
    }
  };

  const sync = async () => {
    setSyncing(true);
    try {
      const { action_id } = await api('/blacklists/sync', { method: 'POST' });
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 2000));
        if (!mounted.current) return;
        const action = await api(`/actions/${action_id}`);
        if (!mounted.current) return;
        if (action.status === 'completed') {
          const r = action.result || {};
          notify.success(`Blacklist synced from Discord: ${r.found ?? 0} found · ${r.added ?? 0} added · ${r.updated ?? 0} updated · ${r.skipped ?? 0} skipped (no SteamID64 or already listed)`);
          reload();
          return;
        }
        if (action.status === 'failed') {
          notify.error(`Sync failed: ${action.error}`);
          return;
        }
      }
      notify.info('The bot has not finished yet. Refresh in a moment to see the results.');
    } catch (error: any) {
      if (mounted.current) notify.error(error.message);
    } finally {
      if (mounted.current) setSyncing(false);
    }
  };

  const matches = (row: Row) => !query
    || `${row.id} ${row.steam_id64} ${row.steam?.persona_name || ''} ${row.in_game_name || ''} ${row.reason}`.toLowerCase().includes(query.toLowerCase());
  const active = rows.filter(r => r.active && matches(r));
  const removed = rows.filter(r => !r.active && matches(r));
  const total = rows.filter(r => r.active).length;
  const owner = modal === 'add' ? members.find(m => m.steam_id64 && m.steam_id64 === steam.trim()) : undefined;

  const playerCell = (row: Row) => <Person
    avatar={row.steam?.avatar_url}
    name={row.steam?.persona_name || row.in_game_name || 'Unknown Steam player'}
    sub={<>
      {row.id}
      {row.linked_member && <>
        {' · '}
        <Tooltip label="Linked their Steam account in the member panel">
          <span>⛓ {row.linked_member.display_name}{row.linked_member.in_server ? '' : ' (left)'}</span>
        </Tooltip>
      </>}
    </>}
  />;
  const steamCell = (row: Row) => <Anchor href={steamProfileUrl(row)} target="_blank" rel="noreferrer" size="sm" ff="monospace">
    {row.steam_id64}
  </Anchor>;

  return <>
    <Header title="Blacklist" subtitle="Steam-enriched records. Changes update the source Discord blacklist embed and create an audit event." />
    <Stack gap="lg">
      <Paper p="md" radius="md">
        <Stack gap="md">
          <Group gap="sm" wrap="wrap">
            <Group gap="xs">
              <Title order={3} tt="uppercase">Blacklisted players</Title>
              <Badge variant="light">{total}</Badge>
            </Group>
            <TextInput
              flex={1}
              miw={220}
              aria-label="Search blacklist"
              placeholder="Search ID, SteamID64, name, or reason"
              value={query}
              onChange={e => setQuery(e.currentTarget.value)}
            />
            <Button
              variant="default"
              onClick={sync}
              loading={syncing}
              title="Import the blacklist embeds already posted in the Discord blacklist channel"
            >
              ⟳ Sync from Discord
            </Button>
            <Button onClick={openAdd}>+ Add blacklist</Button>
          </Group>
          {active.length
            ? <Table.ScrollContainer minWidth={760}>
                <Table>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Player</Table.Th>
                      <Table.Th>SteamID64</Table.Th>
                      <Table.Th>Reason</Table.Th>
                      <Table.Th>Added</Table.Th>
                      <Table.Th><VisuallyHidden>Actions</VisuallyHidden></Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {active.map(row => <Table.Tr key={row.id}>
                      <Table.Td>{playerCell(row)}</Table.Td>
                      <Table.Td>{steamCell(row)}</Table.Td>
                      <Table.Td>{row.reason}</Table.Td>
                      <Table.Td>{date(row.created_at)}</Table.Td>
                      <Table.Td>
                        <Group gap="xs" wrap="nowrap" justify="flex-end">
                          <Button size="xs" variant="default" onClick={() => openEdit(row)}>Edit reason</Button>
                          <Button
                            size="xs"
                            color="red"
                            loading={removing === row.id}
                            disabled={Boolean(removing) && removing !== row.id}
                            onClick={() => remove(row)}
                          >
                            Remove
                          </Button>
                        </Group>
                      </Table.Td>
                    </Table.Tr>)}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            : <EmptyState title={query ? 'No matching blacklist records' : 'Nobody is blacklisted'}>
                {query ? 'Try a different search.' : 'Players added with /blacklist or + Add blacklist will appear here.'}
              </EmptyState>}
        </Stack>
      </Paper>

      {removed.length > 0 && <Accordion variant="contained" radius="md">
        <Accordion.Item value="removed">
          <Accordion.Control>Removed records ({removed.length})</Accordion.Control>
          <Accordion.Panel>
            <Table.ScrollContainer minWidth={640}>
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Player</Table.Th>
                    <Table.Th>SteamID64</Table.Th>
                    <Table.Th>Reason</Table.Th>
                    <Table.Th>Added</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {removed.map(row => <Table.Tr key={row.id}>
                    <Table.Td>{playerCell(row)}</Table.Td>
                    <Table.Td>{steamCell(row)}</Table.Td>
                    <Table.Td>{row.reason}</Table.Td>
                    <Table.Td>{date(row.created_at)}</Table.Td>
                  </Table.Tr>)}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>}
    </Stack>

    {modal === 'add' && <FormModal title="Add to blacklist" close={close}>
      <form onSubmit={submit}>
        <Stack gap="md">
          <Text size="sm" c="dimmed">Works for players who are not in the Discord: only the SteamID64 is needed.</Text>
          <TextInput
            label="SteamID64"
            required
            data-autofocus
            pattern="\d{17}"
            value={steam}
            onChange={e => setSteam(e.currentTarget.value)}
            placeholder="17-digit SteamID64"
          />
          {owner && <Alert color="yellow" variant="light">
            ⛓ This Steam account is linked to Discord member <b>{owner.display_name}</b> (@{owner.username}).
          </Alert>}
          <TextInput label="In-game name" value={name} onChange={e => setName(e.currentTarget.value)} placeholder="Optional" />
          <Textarea label="Reason" required minLength={3} autosize minRows={3} value={reason} onChange={e => setReason(e.currentTarget.value)} />
          <Group gap="xs">
            <Button type="submit" color="red" loading={saving}>Add blacklist</Button>
            <Button variant="default" onClick={close} disabled={saving}>Cancel</Button>
          </Group>
        </Stack>
      </form>
    </FormModal>}

    {modal === 'edit' && editing && <FormModal title={`Edit ${editing.id}`} close={close}>
      <form onSubmit={edit}>
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {editing.steam?.persona_name || editing.in_game_name || 'Unknown Steam player'} · {editing.steam_id64}
          </Text>
          <Textarea
            label="Reason"
            required
            data-autofocus
            minLength={3}
            autosize
            minRows={3}
            value={reason}
            onChange={e => setReason(e.currentTarget.value)}
          />
          <Group gap="xs">
            <Button type="submit" loading={saving}>Save reason</Button>
            <Button variant="default" onClick={close} disabled={saving}>Cancel</Button>
          </Group>
        </Stack>
      </form>
    </FormModal>}
  </>;
}
