import React from 'react';
import { Avatar, Box, Group, Modal, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';

// Building blocks shared by the Command Center and Member Panel pages. Look: phoenix.css.

/** Drifting embers, phoenix watermark and light sweep behind the staff and member areas. */
export const Ambient = () => <div className="po-ambient" aria-hidden="true" />;

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return <Group justify="space-between" align="flex-end" mb="lg" wrap="wrap" gap="sm">
    <Box>
      <Title order={2} tt="uppercase" className="po-page-title">{title}</Title>
      {subtitle && <Text c="dimmed" size="sm" mt={4}>{subtitle}</Text>}
    </Box>
    {actions && <Group gap="xs">{actions}</Group>}
  </Group>;
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <Text component="span" size="xs" fw={700} c="ember" className="u-letter-spacing-3px" tt="uppercase">{children}</Text>;
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return <Paper p="xl" radius="md" ta="center" className="po-feature">
    <Stack gap="xs" align="center">
      <Title order={4}>{title}</Title>
      {children && <Text c="dimmed" size="sm">{children}</Text>}
      {action}
    </Stack>
  </Paper>;
}

export type Stat = { label: string; value: React.ReactNode };
export function StatGrid({ stats }: { stats: Stat[] }) {
  return <SimpleGrid cols={{ base: 2, sm: 3, lg: Math.min(stats.length, 6) }} spacing="sm" mb="lg">
    {stats.map(stat => <Paper key={stat.label} p="md" className="po-stat">
      <Text ff="heading" fz={50} lh={1} fw={700} className="po-stat-value">{stat.value ?? '—'}</Text>
      <Text size="xs" tt="uppercase" mt={8} className="po-stat-label">{stat.label}</Text>
    </Paper>)}
  </SimpleGrid>;
}

/** Avatar + name + secondary line, used in tables and cards. */
export function Person({ avatar, name, sub, size = 36 }: { avatar?: string | null; name: React.ReactNode; sub?: React.ReactNode; size?: number }) {
  return <Group gap="sm" wrap="nowrap">
    <Avatar src={avatar || null} size={size} radius="xl" alt="" />
    <Box miw={0}>
      <Text size="sm" fw={600} truncate>{name}</Text>
      {sub && <Text size="xs" c="dimmed" truncate>{sub}</Text>}
    </Box>
  </Group>;
}

/** Modal that is always open while mounted: render it conditionally and pass `close`. */
export function FormModal({ title, close, children, size = 'lg' }: { title: string; close: () => void; children: React.ReactNode; size?: string }) {
  return <Modal opened onClose={close} title={<Title order={3} tt="uppercase">{title}</Title>} size={size}>{children}</Modal>;
}
