import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Center, Indicator, Loader, Stack, Text, VisuallyHidden } from '@mantine/core';
import { LuTriangleAlert } from 'react-icons/lu';
import { api, Row } from '../lib/api';
import { presenceColors, presenceLabels } from '../lib/format';
import { EmptyState } from '../components/common/blocks';

export const MP = '/member';

/** Fetches `path` once on mount; exposes loading / error so pages never show "empty" while loading or failing. */
export function useApi<T>(path: string, initial: T, coerce?: (value: unknown) => T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const alive = useRef(true);
  const coerceRef = useRef(coerce);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    try {
      const value = await api(path);
      if (!alive.current) return;
      setData(coerceRef.current ? coerceRef.current(value) : value);
      setError('');
    } catch (e) {
      if (alive.current) setError((e as Error).message || 'Request failed');
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => { load(); }, [load]);

  return { data, setData, loading, error, reload: load };
}

export const asList = (value: unknown): Row[] => Array.isArray(value) ? value : [];

/** Convenience wrapper for endpoints that return an array. */
export const useList = (path: string) => useApi<Row[]>(path, [], asList);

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

/** Status dot on an avatar, with a text label for screen readers and a tooltip. */
export function PresenceIndicator({ status, children, size = 12, offset = 4 }: { status: string; children: React.ReactNode; size?: number; offset?: number }) {
  const label = presenceLabels[status] || presenceLabels.offline;
  return <Indicator
    color={presenceColors[status] || presenceColors.offline}
    size={size}
    offset={offset}
    position="bottom-end"
    withBorder
    title={label}
  >
    {children}
    <VisuallyHidden>Status: {label}</VisuallyHidden>
  </Indicator>;
}

export const meetingStatusColor: Record<string, string> = { pending: 'yellow', approved: 'teal', rejected: 'red' };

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
