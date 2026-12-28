import { describe, expect, it } from 'vitest';
import { Prediction } from '../src/models/Prediction';

// Freeze the classic payout categories independently of the production
// scorer's additive rules. Partial credit for a team's goals starts in GW19.
function classicPayout(home: number, away: number, finalHome: number, finalAway: number): number {
  const pick = home - away;
  const result = finalHome - finalAway;
  if (home === finalHome && away === finalAway) return result === 0 ? 8 : 7;
  if (pick === result) return result === 0 ? 4 : 3;
  return pick * result > 0 ? 1 : 0;
}

describe('classic scoring (GW1–18)', () => {
  it.each([
    { name: 'exact goalless draw', h: 0, a: 0, fh: 0, fa: 0, points: 8 },
    { name: 'inexact draw', h: 1, a: 1, fh: 2, fa: 2, points: 4 },
    { name: 'exact away win', h: 1, a: 3, fh: 1, fa: 3, points: 7 },
    { name: 'correct signed margin', h: 2, a: 1, fh: 3, fa: 2, points: 3 },
    { name: 'winner and one correct team score', h: 3, a: 1, fh: 3, fa: 0, points: 1 },
    { name: 'wrong winner with one correct team score', h: 2, a: 1, fh: 2, fa: 3, points: 0 },
    { name: 'reversed margin', h: 0, a: 2, fh: 2, fa: 0, points: 0 },
    { name: 'draw predicted for a win', h: 1, a: 1, fh: 1, fa: 0, points: 0 },
  ])('$name', ({ h, a, fh, fa, points }) => {
    expect(Prediction.calculatePoints(h, a, fh, fa)).toBe(points);
    expect(Prediction.calculatePoints(h, a, fh, fa, true)).toBe(points * 2);
  });

  it('preserves every supported pick and result, with and without the weekly double', () => {
    const goals = Array.from({ length: 21 }, (_, n) => n);
    const scores = goals.flatMap(h => goals.map(a => [h, a] as const));
    let checked = 0;
    for (const [h, a] of scores) {
      for (const [fh, fa] of scores) {
        const expected = classicPayout(h, a, fh, fa);
        const single = Prediction.calculatePoints(h, a, fh, fa, false);
        const doubled = Prediction.calculatePoints(h, a, fh, fa, true);
        // Keep matcher overhead out of the hot loop while reporting the first
        // mismatched prediction and result in full.
        if (single !== expected || doubled !== expected * 2) {
          expect({ single, doubled }, `Pick ${h}–${a}, result ${fh}–${fa}`).toEqual({
            single: expected,
            doubled: expected * 2,
          });
        }
        checked++;
      }
    }
    expect(checked).toBe(194_481);
  });
});
