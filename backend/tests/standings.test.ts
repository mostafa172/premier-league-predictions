import { describe, expect, it } from 'vitest';
import { rankStandings } from '../src/services/standings';

const player = (id: number, scores: Record<number, number>) => ({
  id, username: 'Player' + String(id).padStart(2, '0'), scores
});

describe('standings', () => {
  it('compares overall positions before the latest scored week, even across gaps', () => {
    const result = rankStandings([
      player(1, { 1: 10, 3: 0 }), player(2, { 1: 5, 3: 8 }), player(3, { 3: 3 })
    ], [3, 1], 1);
    expect(result.overall.map(r => [r.userId, r.totalPoints, r.movement])).toEqual([
      [2, 13, 1], [1, 10, -1], [3, 3, null]
    ]);
    // Already-awarded points, including doubles, pass through unchanged.
    expect(result.gameweeks[0].rows.map(r => [r.userId, r.totalPoints])).toEqual([[2, 8], [3, 3]]);
    expect(result.gameweeks[1].rows.map(r => r.userId)).toEqual([1, 2]);
  });

  it('ranks the full field before returning top ten plus the viewer', () => {
    const players = Array.from({ length: 12 }, (_, i) => player(i + 1, { 1: 12 - i, 2: i === 11 ? 15 : 1 }));
    const result = rankStandings(players, [2, 1], 11);
    expect(result.overall).toHaveLength(11);
    expect(result.overall[0]).toMatchObject({ userId: 12, movement: 11 });
    expect(result.overall[10]).toMatchObject({ userId: 11, rank: 12, movement: -1 });
    expect(result.gameweeks[0].rows[10]).toMatchObject({ userId: 11, rank: 12 });
  });

  it('counts every member but ranks only scorers in the supplied username order for ties', () => {
    const result = rankStandings([player(1, { 1: 4 }), player(2, { 1: 4 }), player(3, {})], [1]);
    expect(result.memberCount).toBe(3);
    expect(result.overall.map(r => r.movement)).toEqual([null, null]);
    expect(result.gameweeks[0].rows.map(r => [r.id, r.rank])).toEqual([[1, 1], [2, 2]]);
    expect(rankStandings([player(1, {})], [], 1)).toMatchObject({ overall: [], gameweeks: [] });
  });

  it('shows all league scorers beyond ten and applies eligibility per week and to prior ranks', () => {
    const players = Array.from({ length: 12 }, (_, i) => player(i + 1, { 1: 1, 2: i }));
    const result = rankStandings([...players, player(13, { 1: 0, 2: 20 }), player(14, { 2: 0 })], [2, 1]);
    expect(result.overall).toHaveLength(13);
    expect(result.overall[0]).toMatchObject({ id: 13, rank: 1, movement: null });
    expect(result.gameweeks[0].rows.map(r => r.id)).toEqual([13,12,11,10,9,8,7,6,5,4,3,2]);
    expect(result.gameweeks[1].rows).toHaveLength(12);
  });
});
