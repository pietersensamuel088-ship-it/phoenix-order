import React from 'react';
import { LuCircleDollarSign, LuMapPin, LuRadar } from 'react-icons/lu';
import { notify } from '../../app/ui';
import { AlertModule } from './engine';

export const moduleInfo: Record<AlertModule, { label: string; color: string; icon: React.ReactNode }> = {
  scanner: { label: 'Base Scanner', color: 'cyan', icon: <LuRadar /> },
  territory: { label: 'Territory', color: 'lime', icon: <LuMapPin /> },
  payouts: { label: 'Payouts', color: 'yellow', icon: <LuCircleDollarSign /> },
};

export async function copy(text: string, what = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    notify.success(what);
  } catch {
    notify.error('Could not copy automatically — select the text and press Ctrl+C.');
  }
}

export const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour12: false });
