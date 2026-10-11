// Small display helpers shared by every page.
export const date = (value: unknown) => value ? new Date(value as string).toLocaleString() : '—';
export const dateShort = (value: unknown) => value ? new Date(value as string).toLocaleDateString() : '—';
export const pretty = (value: string) => String(value || '').replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
/** Canonical Steam profile link for a SteamID64. */
export const steamProfileUrl = (steamId: string) => `https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}`;
/** Discord role colour (an int) as a CSS hex colour, or undefined for "no colour". */
export const roleColor = (color?: number | null) => color ? `#${color.toString(16).padStart(6, '0')}` : undefined;
/** Value for an <input type="datetime-local"> in the browser's own timezone. */
export const localDateTime = (value: unknown) => {
  if (!value) return '';
  const d = new Date(value as string);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const presenceColors: Record<string, string> = { online: '#23a55a', idle: '#f0b232', dnd: '#f23f43', offline: '#80848e' };
export const presenceLabels: Record<string, string> = { online: 'Online', idle: 'Idle', dnd: 'Do not disturb', offline: 'Offline' };
export const presenceOf = (member: { status?: string; online?: boolean }) => member.status || (member.online ? 'online' : 'offline');
