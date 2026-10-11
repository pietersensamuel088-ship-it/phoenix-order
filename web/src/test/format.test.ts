import { describe, expect, it } from 'vitest';
import { date, localDateTime, presenceOf, pretty, roleColor } from '../lib/format';

describe('format helpers', () => {
  it('pretty-prints snake_case', () => {
    expect(pretty('active_blacklists')).toBe('Active Blacklists');
    expect(pretty(undefined as unknown as string)).toBe('');
  });
  it('shows a dash for missing dates', () => {
    expect(date(null)).toBe('—');
    expect(date('')).toBe('—');
  });
  it('formats Discord role colours', () => {
    expect(roleColor(0xff6826)).toBe('#ff6826');
    expect(roleColor(0x00ff)).toBe('#0000ff');
    expect(roleColor(0)).toBeUndefined();
    expect(roleColor(null)).toBeUndefined();
  });
  it('fills datetime-local inputs in local time, not UTC', () => {
    const local = new Date(2026, 9, 4, 9, 5); // 4 Oct 2026 09:05 in the machine's timezone
    expect(localDateTime(local.toISOString())).toBe('2026-10-04T09:05');
    // Round trip: what the form sends back is the same instant.
    expect(new Date(localDateTime(local.toISOString())).getTime()).toBe(local.getTime());
    expect(localDateTime(null)).toBe('');
    expect(localDateTime('not a date')).toBe('');
  });
  it('derives presence from status or the online flag', () => {
    expect(presenceOf({ status: 'dnd' })).toBe('dnd');
    expect(presenceOf({ online: true })).toBe('online');
    expect(presenceOf({})).toBe('offline');
  });
});
