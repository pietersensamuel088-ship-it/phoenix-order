import React from 'react';
import { Indicator, VisuallyHidden } from '@mantine/core';
import { presenceColors, presenceLabels } from '../../lib/format';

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
