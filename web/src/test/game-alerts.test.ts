import { describe, expect, it } from 'vitest';
import { buildLeaderboard, turfSummary } from '../pages/game-alerts';

const fights = [
  { war: true, territory: 'A', start: '1', won: 2, lost: 1, outcome: 'fight', kills: [
    { killer: 'Me', victim: 'Foe', killer_ours: true }, { killer: 'Me', victim: 'Foe2', killer_ours: true }, { killer: 'Foe', victim: 'Bud', victim_ours: true }] },
  { war: true, territory: 'B', start: '2', won: 1, lost: 0, outcome: 'defended', kills: [{ killer: 'Me', victim: 'Foe', killer_ours: true }] },
  { war: false, territory: 'C', start: '3', won: 9, lost: 9, kills: [{ killer: 'X', victim: 'Y' }] },
];

describe('turf scoreboard', () => {
  it('aggregates players', () => {
    const b = buildLeaderboard(fights);
    expect(b[0]).toMatchObject({ player: 'Me', kills: 3, deaths: 0, kd: 3, wars: 2, ours: true });
    expect(b.find(p => p.player === 'Foe')).toMatchObject({ kills: 1, deaths: 2, kd: 0.5, wars: 2, ours: false });
    expect(b.find(p => p.player === 'X')).toBeUndefined();
  });
  it('ranks equal kills by better K/D first', () => {
    const tie = [{ war: true, territory: 'A', start: '1', won: 0, lost: 0, kills: [
      { killer: 'P', victim: 'Q' }, { killer: 'Q', victim: 'P' }, { killer: 'Q', victim: 'R' }, { killer: 'P', victim: 'R' }, { killer: 'R', victim: 'Q' }] }];
    expect(buildLeaderboard(tie).map(p => p.player).slice(0, 2)).toEqual(['P', 'Q']);
  });
  it('summarises wars', () => {
    expect(turfSummary(fights)).toEqual({ wars: 2, our_kills: 3, our_deaths: 1, kd: 3, wins: 1, losses: 0 });
  });
});
