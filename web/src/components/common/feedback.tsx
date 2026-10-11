import React from 'react';
import { Alert, Button, Center, Loader, Stack, Text } from '@mantine/core';
import { LuTriangleAlert } from 'react-icons/lu';
import { EmptyState } from './blocks';

export function Loading({ label }: { label: string }) {
  return <Center py="xl">
    <Stack align="center" gap="xs">
      <Loader size="sm" />
      <Text size="sm" c="dimmed">{label}</Text>
    </Stack>
  </Center>;
}

export function LoadError({ error, retry, title = 'Could not load this page' }: { error: string; retry?: () => void; title?: string }) {
  return <Alert color="red" variant="light" icon={<LuTriangleAlert />} title={title} mb="md">
    <Stack gap="xs" align="flex-start">
      <Text size="sm">{error}</Text>
      {retry && <Button size="xs" variant="light" color="red" onClick={() => retry()}>Try again</Button>}
    </Stack>
  </Alert>;
}

/** Shared loading / error / empty switch for list pages. */
export function ListState({ loading, error, empty, reload, loadingLabel, emptyTitle, emptyText, children }: {
  loading: boolean; error: string; empty: boolean; reload: () => void;
  loadingLabel: string; emptyTitle: string; emptyText?: React.ReactNode; children: React.ReactNode;
}) {
  if (error && empty) return <LoadError error={error} retry={reload} />;
  if (loading && empty) return <Loading label={loadingLabel} />;
  if (empty) return <EmptyState title={emptyTitle}>{emptyText}</EmptyState>;
  return <>
    {error && <LoadError error={error} retry={reload} title="Could not refresh" />}
    {children}
  </>;
}
