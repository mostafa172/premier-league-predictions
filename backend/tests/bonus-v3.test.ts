import { describe, expect, it } from 'vitest';
import { chooseBonuses, isHalfBonus, matchesBonus, recordBonuses } from '../src/services/bonuses/choices';
import { buildHalfForecast, type HalfShares } from '../src/services/bonuses/forecast';
import { previousLeagueSeason } from '../src/services/bonuses/history';

describe('halftime evidence', () => {
  const previous = previousLeagueSeason(new Map());
  const game = { homeTeamId: 1, awayTeamId: 2, homeScore: 3, awayScore: 1 };

  it('starts with the 2025–26 league split and excludes missing or invalid halftime scores', () => {
    const unknown = [game, { ...game, halftimeHome: 4, halftimeAway: 1 }];
    const shares = buildHalfForecast(unknown, previous)(1, 2)!;
    expect(shares[0]).toBeCloseTo(452 / 1045, 12);
    expect(shares[1]).toBeCloseTo(452 / 1045, 12);
    expect(buildHalfForecast(unknown, null)(1, 2)).toBeUndefined();
  });

  it('combines scoring and opposing concession timing without double-counting meetings', () => {
    const predict = buildHalfForecast([
      { ...game, halftimeHome: 1, halftimeAway: 0 },
      { ...game, homeTeamId: 3, halftimeHome: 2, halftimeAway: 1 },
    ], previous);
    const prior = 40 * (452 + 4) / (1045 + 8);
    expect(predict(1, 2)).toEqual([(prior + 3) / 46, (prior + 1) / 42]);
    expect(predict(2, 1)).toEqual(predict(1, 2)!.reverse());
  });
});

describe('V3 split-score conditions', () => {
  type Condition = Parameters<typeof matchesBonus>[0];
  const cases: [Condition, boolean][] = [
    [{ kind: 'half_at_least', half: 'first', threshold: 2 }, false],
    [{ kind: 'half_at_least', half: 'second', threshold: 2 }, true],
    [{ kind: 'half_at_most', half: 'first', threshold: 1 }, true],
    [{ kind: 'half_at_most', half: 'second', threshold: 1 }, false],
    [{ kind: 'half_goalless', half: 'first' }, false],
    [{ kind: 'more_goals_in_half', half: 'second' }, true],
    [{ kind: 'more_goals_in_half', half: 'first' }, false],
    [{ kind: 'both_halves_score' }, true],
    [{ kind: 'team_scores_both_halves', side: 'home' }, true],
    [{ kind: 'team_scores_both_halves', side: 'away' }, false],
    [{ kind: 'halftime_draw' }, false],
    [{ kind: 'halftime_lead', side: 'away' }, false],
    [{ kind: 'halftime_lead', side: 'home' }, true],
  ];

  it.each(cases)('checks %o at 1–0 HT and 2–1 FT', (choice, expected) => {
    expect(isHalfBonus(choice)).toBe(true);
    expect(matchesBonus(choice, 2, 1, 1, 0)).toBe(expected);
    expect(matchesBonus(choice, 2, 1, null, null)).toBe(false);
    expect(matchesBonus(choice, 2, 1, 0, undefined)).toBe(false);
    expect(matchesBonus(choice, 2, 1, 3, 1)).toBe(false);
  });

  it('handles zeroes and tied halves explicitly', () => {
    expect(matchesBonus({ kind: 'halftime_draw' }, 3, 0, 0, 0)).toBe(true);
    expect(matchesBonus({ kind: 'half_goalless', half: 'first' }, 3, 0, 0, 0)).toBe(true);
    expect(matchesBonus({ kind: 'half_goalless', half: 'second' }, 3, 0, 3, 0)).toBe(true);
    expect(matchesBonus({ kind: 'both_halves_score' }, 3, 0, 3, 0)).toBe(false);
    for (const half of ['first', 'second'] as const) {
      expect(matchesBonus({ kind: 'more_goals_in_half', half }, 1, 1, 0, 1)).toBe(false);
    }
  });
});

describe('V3 menu selection', () => {
  it('matches the first GW19 playground menu and preserves its variety penalties after reload', () => {
    const seen = new Map<string, number>();
    const first = chooseBonuses(1.489286075936842, .8041685870171053, 'league-v1/19/560724', seen,
      [.3953418027828191, .42214912280701755]);
    expect(first).toMatchObject([
      { kind: 'total_at_least', threshold: 2, points: 1 },
      { kind: 'more_goals_in_half', half: 'second', points: 2 },
      { kind: 'clean_sheet', side: 'away', points: 3 },
    ]);
    expect(first[1].probability).toBeCloseTo(.4693703311060594, 9);
    const replay = new Map<string, number>();
    recordBonuses(JSON.parse(JSON.stringify(first)), replay);
    const next = (seen: Map<string, number>) => chooseBonuses(2.5689787389789474, .8670485934394737,
      'league-v1/19/560730', seen, [.4449976292081555, .4377667140825035]);
    const second = next(seen);
    expect(next(replay)).toEqual(second);
    expect(second.map(c => c.kind)).toEqual(['both_halves_score', 'one_or_both_fail', 'total_exact']);
  });

  it('keeps the one-half limit and independently winnable pairs across all fallback tiers', () => {
    const seen = new Map<string, number>();
    for (const h of [0, .5, 1, 1.5, 2.5, 4, 1_000]) {
      for (const a of [0, .5, 1.2, 3]) {
        const trio = chooseBonuses(h, a, 'test/' + h + '/' + a, seen, [.45, .41]);
        expect(trio.map(c => c.points)).toEqual([1, 2, 3]);
        expect(trio.filter(isHalfBonus).length).toBeLessThanOrEqual(1);
        const outcomes = [new Set<number>(), new Set<number>(), new Set<number>()];
        for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4; v++) {
          for (let x = 0; x <= 4; x++) for (let y = 0; y <= 4; y++) {
            const bits = trio.map(choice => Number(matchesBonus(choice, u + x, v + y, u, v)));
            for (let i = 0; i < 3; i++) outcomes[i].add(2 * bits[i] + bits[(i + 1) % 3]);
          }
        }
        for (const pair of outcomes) expect([...pair]).toEqual(expect.arrayContaining([1, 2, 3]));
      }
    }
  });

  it('requires valid half shares, allowing the full-time library alone when absent', () => {
    const seen = new Map<string, number>();
    for (const shares of [[-1, 1], [NaN, .5], [1, 0]] as HalfShares[]) {
      expect(() => chooseBonuses(1, 1, 'test', seen, shares)).toThrow();
    }
    expect(seen.size).toBe(0);
    expect(chooseBonuses(1, 1, 'test', seen).some(isHalfBonus)).toBe(false);
  });
});
