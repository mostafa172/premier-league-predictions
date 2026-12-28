import { describe, expect, it } from 'vitest';
import { chooseBonuses, matchesBonus, recordBonuses, type BonusChoice } from '../src/services/bonuses/choices';

describe('bonus conditions', () => {
  const cases: [BonusChoice, number, number, boolean][] = [
    [{ kind: 'total_at_least', threshold: 4, points: 2, probability: .4 }, 3, 1, true],
    [{ kind: 'total_at_most', threshold: 2, points: 2, probability: .4 }, 1, 1, true],
    [{ kind: 'total_exact', threshold: 3, points: 3, probability: .2 }, 1, 3, false],
    [{ kind: 'team_at_least', side: 'away', threshold: 1, points: 1, probability: .6 }, 3, 0, false],
    [{ kind: 'team_at_most', side: 'home', threshold: 1, points: 2, probability: .4 }, 1, 3, true],
    [{ kind: 'clean_sheet', side: 'away', points: 3, probability: .2 }, 0, 0, true],
    [{ kind: 'clean_sheet', side: 'home', points: 2, probability: .4 }, 2, 0, true],
    [{ kind: 'both_score', points: 1, probability: .6 }, 1, 0, false],
    [{ kind: 'one_or_both_fail', points: 2, probability: .4 }, 0, 0, true],
    [{ kind: 'win_by_at_least', side: 'away', threshold: 2, points: 3, probability: .2 }, 1, 3, true],
    [{ kind: 'win_by_at_least', side: 'home', threshold: 2, points: 3, probability: .2 }, 1, 3, false],
  ];
  it.each(cases)('settles %o for %i–%i', (choice, home, away, expected) => {
    expect(matchesBonus(choice, home, away)).toBe(expected);
  });
});

describe('deterministic bonus trios', () => {
  it('can replay the same week after a partial publication', () => {
    const seen = new Map<string, number>();
    const first = chooseBonuses(1.6, 1.1, '19/1', seen);
    const next = chooseBonuses(1.6, 1.1, '19/2', seen);
    const replay = new Map<string, number>();
    recordBonuses(JSON.parse(JSON.stringify(first)), replay);
    expect(chooseBonuses(1.6, 1.1, '19/2', replay)).toEqual(next);
    expect(replay).toEqual(seen);
    expect(chooseBonuses(1.6, 1.1, '19/1', new Map())).toEqual(first);
    expect(next).not.toEqual(first);
  });

  it('uses the tight tiers when available and matches independent score probabilities', () => {
    const trio = chooseBonuses(1.7, 1.2, 'week19', new Map());
    const tiers = [[.60, .80], [.32, .50], [.18, .30]];
    function poisson(rate: number, goals: number): number {
      return goals === 0 ? Math.exp(-rate) : poisson(rate, goals - 1) * rate / goals;
    }
    trio.forEach((choice, index) => {
      expect(choice.probability).toBeGreaterThanOrEqual(tiers[index][0]);
      expect(choice.probability).toBeLessThanOrEqual(tiers[index][1]);
      let probability = 0;
      for (let h = 0; h <= 25; h++) {
        for (let a = 0; a <= 25; a++) {
          if (matchesBonus(choice, h, a)) probability += poisson(1.7, h) * poisson(1.2, a);
        }
      }
      expect(choice.probability).toBeCloseTo(probability, 6);
    });
  });

  it('widens the bands before changing the scoring estimates', () => {
    const [easy] = chooseBonuses(.8, .7, 's', new Map());
    expect(easy).toMatchObject({ kind: 'team_at_least', threshold: 1, side: 'home' });
    expect(easy.probability).toBeCloseTo(1 - Math.exp(-.8), 7);
    expect(easy.probability).toBeLessThan(.60);
  });

  it.each([[0, 0], [0.05, 4], [4, 0.05], [1.5, 1.2], [3, 3], [1000, 1000]])(
    'always offers three compatible, non-redundant conditions at %f vs %f',
    (homeGoals, awayGoals) => {
      const trio = chooseBonuses(homeGoals, awayGoals, '19/2', new Map());
      expect(trio.map(b => b.points)).toEqual([1, 2, 3]);
      const [easy, medium, hard] = trio.map(b => b.probability);
      expect(easy).toBeGreaterThanOrEqual(.55);
      expect(easy).toBeLessThanOrEqual(.8);
      expect(medium).toBeGreaterThanOrEqual(.32);
      expect(medium).toBeLessThan(.55);
      expect(hard).toBeGreaterThanOrEqual(.12);
      expect(hard).toBeLessThan(.32);
      for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) {
        const outcomes = new Set<number>();
        for (let h = 0; h <= 10; h++) {
          for (let a = 0; a <= 10; a++) {
            outcomes.add(Number(matchesBonus(trio[i], h, a)) * 2 + Number(matchesBonus(trio[j], h, a)));
          }
        }
        expect([...outcomes]).toEqual(expect.arrayContaining([1, 2, 3]));
      }
    }
  );

  it('rejects invalid estimates without consuming any choices', () => {
    const seen = new Map<string, number>();
    for (const invalid of [-1, Infinity, NaN]) {
      expect(() => chooseBonuses(1, invalid, '19/1', seen)).toThrow();
    }
    expect(seen.size).toBe(0);
  });
});
