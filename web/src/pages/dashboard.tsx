import React from 'react';
import { Paper, Stack, Table as MantineTable, Text, Title } from '@mantine/core';
import { Row } from '../lib/api';
import { date, pretty } from '../lib/format';
import { EmptyState, PageHeader as Header, StatGrid } from '../components/common/blocks';

const cell = (value: unknown) =>
  typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '—');

export function Table({ title, rows, columns }: { title: string; rows: Row[]; columns: string[] }) {
  return (
    <>
      <Header title={title} subtitle="Live records from the Phoenix Order database." />
      <MantineTable.ScrollContainer minWidth={640}>
        <MantineTable striped>
          <MantineTable.Thead>
            <MantineTable.Tr>
              {columns.map(c => <MantineTable.Th key={c}>{pretty(c)}</MantineTable.Th>)}
            </MantineTable.Tr>
          </MantineTable.Thead>
          <MantineTable.Tbody>
            {rows.map((row, i) => (
              <MantineTable.Tr key={row.id || i}>
                {columns.map(c => <MantineTable.Td key={c}>{cell(row[c])}</MantineTable.Td>)}
              </MantineTable.Tr>
            ))}
          </MantineTable.Tbody>
        </MantineTable>
      </MantineTable.ScrollContainer>
    </>
  );
}

function Activity({ items }: { items: Row[] }) {
  return (
    <section>
      <Title order={3} tt="uppercase" mb="sm">Recent activity</Title>
      {items.length ? (
        <Stack gap="xs">
          {items.map((item, i) => (
            <Paper key={i} p="sm" radius="md">
              <Text fw={700} size="sm">{pretty(item.action)}</Text>
              <Text size="sm" c="dimmed">{item.reason || 'No reason provided'}</Text>
              <Text size="xs" c="dimmed" mt={4}>{date(item.at)}</Text>
            </Paper>
          ))}
        </Stack>
      ) : (
        <EmptyState title="No activity yet">No audit activity recorded yet.</EmptyState>
      )}
    </section>
  );
}

const DASHBOARD_STATS = ['members', 'online_members', 'active_loas', 'active_blacklists', 'recent_promotions', 'recent_demotions'];

export function Dashboard({ stats }: { stats: Row }) {
  return (
    <>
      <Header title="Command overview" subtitle="Live Discord-synchronized operational status." />
      <StatGrid stats={DASHBOARD_STATS.map(key => ({ label: pretty(key), value: stats[key] ?? '—' }))} />
      <Activity items={stats.activity || []} />
    </>
  );
}
