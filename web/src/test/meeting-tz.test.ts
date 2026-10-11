import { describe, expect, it } from 'vitest';
import { formatMeetingTime, meetingInstant } from '../components/meeting/meeting-settings';

describe('meeting timezone math', () => {
  it('Fri 23:00 Johannesburg is Fri 17:00 New York during DST', () => {
    const i = meetingInstant(4, '23:00', 'Africa/Johannesburg', new Date('2026-07-01T12:00:00Z'));
    expect(i.toISOString()).toBe('2026-07-03T21:00:00.000Z');
    expect(formatMeetingTime(i, 'America/New_York')).toBe('Fri 17:00 (GMT-4)');
    expect(formatMeetingTime(i, 'Africa/Johannesburg')).toBe('Fri 23:00 (GMT+2)');
  });
});
