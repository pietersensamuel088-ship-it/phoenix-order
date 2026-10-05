import React, { useEffect, useRef, useState } from 'react';
import { Badge, Group, Text } from '@mantine/core';
import { api } from '../../api';

type TrayStatusData = {
  has_token: boolean; connected: boolean; last_seen_at: string | null; state: string | null;
  gmod_running: boolean | null; app_version: string | null; last_test_at: string | null;
};

export const POLL_MS = 10000;
export const FLASH_MS = 5000;

const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s}s` : `${Math.round(s / 60)} min`;
};

/** Live badge for the paired tray app; polls only while the tab is visible. Renders nothing without a token. */
export function TrayStatus() {
  const [st, setSt] = useState<TrayStatusData | null>(null);
  const [flash, setFlash] = useState(false);
  const lastTest = useRef<string | null | undefined>(undefined); // undefined = first poll, never flash
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const poll = () => api('/member/console-status').then((r: TrayStatusData) => {
      if (!alive || !r || typeof r !== 'object' || Array.isArray(r)) return;
      if (lastTest.current !== undefined && r.last_test_at && r.last_test_at !== lastTest.current) {
        setFlash(true);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(false), FLASH_MS);
      }
      lastTest.current = r.last_test_at;
      setSt(r);
    }).catch(e => console.warn('console-status failed', e)); // keep polling
    const start = () => { if (timer === undefined) { poll(); timer = setInterval(poll, POLL_MS); } };
    const stop = () => { clearInterval(timer); timer = undefined; };
    const onVis = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; stop(); clearTimeout(flashTimer.current); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  if (!st?.has_token) return null;
  const bad = st.state === 'error' || st.state === 'paused';
  const [color, label] = bad ? ['red', st.state === 'error' ? 'Error' : 'Paused']
    : st.connected ? ['teal', 'Tray connected']
    : ['gray', st.last_seen_at ? `Tray offline — last seen ${ago(st.last_seen_at)} ago` : 'Never connected'];
  return <Group gap="xs" mt="xs">
    <Badge variant="dot" color={color} data-testid="tray-badge">{label}</Badge>
    {st.connected && st.gmod_running && <Badge size="sm" variant="light" color="orange">GMod running</Badge>}
    {flash && st.last_test_at && <Badge color="orange" variant="filled" role="status">Test received {ago(st.last_test_at)} ago ✓</Badge>}
    {!flash && st.last_test_at && <Text size="xs" c="dimmed">Last test {ago(st.last_test_at)} ago</Text>}
  </Group>;
}
