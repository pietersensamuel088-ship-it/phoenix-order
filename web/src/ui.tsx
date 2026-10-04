import React from 'react';
import { MantineProvider, Text } from '@mantine/core';
import { ModalsProvider, modals } from '@mantine/modals';
import { Notifications, notifications } from '@mantine/notifications';
import { LuCheck, LuInfo, LuTriangleAlert } from 'react-icons/lu';
import { theme } from './theme';

// App-wide toasts and confirmation dialogs (Mantine notifications / modals), replacing window.alert / window.confirm.
type ToastKind = 'success' | 'error' | 'info';
const toastStyle: Record<ToastKind, { color: string; icon: React.ReactNode; autoClose: number }> = {
  success: { color: 'teal', icon: <LuCheck />, autoClose: 5000 },
  error: { color: 'red', icon: <LuTriangleAlert />, autoClose: 8000 },
  info: { color: 'blue', icon: <LuInfo />, autoClose: 5000 },
};
const push = (kind: ToastKind, message: string) => notifications.show({ message, ...toastStyle[kind] });

export const notify = {
  success: (message: string) => push('success', message),
  error: (message: string) => push('error', message),
  info: (message: string) => push('info', message),
};

type ConfirmOptions = { title: string; message?: string; confirmLabel?: string; danger?: boolean };

/** Resolves true when the user confirms, false on cancel / close / Escape. */
export function confirmAction({ title, message, confirmLabel, danger }: ConfirmOptions): Promise<boolean> {
  return new Promise(resolve => {
    let settled = false;
    const settle = (ok: boolean) => { if (!settled) { settled = true; resolve(ok); } };
    modals.openConfirmModal({
      title,
      children: message ? <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{message}</Text> : null,
      labels: { confirm: confirmLabel || 'Confirm', cancel: 'Cancel' },
      confirmProps: { color: danger ? 'red' : undefined, 'data-autofocus': true },
      onConfirm: () => settle(true),
      onCancel: () => settle(false),
      onClose: () => settle(false),
    });
  });
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return <MantineProvider theme={theme} defaultColorScheme="dark" forceColorScheme="dark">
    <Notifications position="bottom-right" limit={5} />
    <ModalsProvider>{children}</ModalsProvider>
  </MantineProvider>;
}
