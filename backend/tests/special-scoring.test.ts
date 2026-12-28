import { afterEach, describe, expect, it, vi } from 'vitest';
import { FixtureStatus } from '../src/models/Fixture';
import { Prediction, type Special } from '../src/models/Prediction';
import type { BonusChoice } from '../src/services/bonuses/choices';

afterEach(() => vi.restoreAllMocks());

const choices: BonusChoice[] = [
  { kind: 'total_exact', threshold: 3, points: 3, probability: .21 },
  { kind: 'both_score', points: 2, probability: .42 },
  { kind: 'team_at_least', side: 'home', threshold: 1, points: 1, probability: .68 },
];

function prediction(special: Special, isDouble = false) {
  const row = Prediction.build({
    userId: 1, fixtureId: 42, predictedHomeScore: 2, predictedAwayScore: 1,
    special, isDouble, bonusPick: 3, points: 0, bonusPoints: 0,
    secondBonusPick: null,
    backupHome: special === 'second_chance' ? 0 : null,
    backupAway: special === 'second_chance' ? 0 : null,
  }, { isNewRecord: false });
  row.fixture = {
    id: 42, gameweek: 19, scoringVersion: 'gw19', status: FixtureStatus.FINISHED,
    homeScore: 2, awayScore: 1, bonusMenu: { choices },
  };
  vi.spyOn(row, 'update').mockImplementation(async patch => Object.assign(row, patch));
  return row;
}

async function settle(row: Prediction, home: number, away: number) {
  Object.assign(row.fixture, { homeScore: home, awayScore: away });
  await row.calculateAndUpdatePoints();
  return { match: row.points - row.bonusPoints, bonus: row.bonusPoints };
}

describe('GW19 special scoring', () => {
  it('defaults to a regular prediction', () => {
    const row = Prediction.build({ userId: 1, fixtureId: 1, predictedHomeScore: 0, predictedAwayScore: 0 });
    expect([row.special, row.backupHome, row.backupAway, row.secondBonusPick]).toEqual([null, null, null, null]);
  });

  const exact: [Special, number, number][] = [
    ['triple', 21, 3], ['twin_double', 14, 3], ['sniper', 20, 3],
    ['precision', 18, 3], ['second_chance', 14, 3], ['bonus_boost', 14, 6],
  ];
  it.each(exact)('%s applies the match multiplier once and keeps rewards separate', async (special, match, bonus) => {
    const row = prediction(special, true);
    expect(await settle(row, 2, 1)).toEqual({ match, bonus });
    await row.calculateAndUpdatePoints();
    expect(row.update).toHaveBeenCalledOnce();
  });

  it('rewards only the exact score for Sniper and the signed margin for Precision', async () => {
    expect(await settle(prediction('sniper'), 3, 2)).toEqual({ match: 3, bonus: 0 });
    const row = prediction('precision');
    expect(await settle(row, 3, 2)).toEqual({ match: 7, bonus: 0 });
    expect(await settle(row, 1, 2)).toEqual({ match: 0, bonus: 3 });
    row.predictedHomeScore = 1;
    expect(await settle(row, 0, 0)).toEqual({ match: 7, bonus: 0 });
  });

  it('uses the better score once and changes the winner of Second Chance on correction', async () => {
    const row = prediction('second_chance', true);
    expect(await settle(row, 0, 0)).toEqual({ match: 14, bonus: 0 });
    expect(await settle(row, 2, 1)).toEqual({ match: 14, bonus: 3 });
    row.backupHome = 4;
    row.backupAway = 3;
    expect(await settle(row, 3, 2)).toEqual({ match: 6, bonus: 0 });
  });

  it.each(['triple', 'sniper', 'precision', 'second_chance', 'twin_double'] as const)
    ('scores both independent picks with %s', async special => {
      const row = prediction(special, true);
      row.secondBonusPick = 2;
      expect((await settle(row, 2, 1)).bonus).toBe(5);
    });

  it('settles each bonus tier independently and cannot award a duplicate tier twice', async () => {
    const row = prediction('bonus_boost');
    row.secondBonusPick = 2;
    expect((await settle(row, 2, 1)).bonus).toBe(10);
    row.special = null;
    expect(await settle(row, 3, 0)).toEqual({ match: 1, bonus: 3 });
    expect(await settle(row, 2, 2)).toEqual({ match: 1, bonus: 2 });
    expect(await settle(row, 0, 0)).toEqual({ match: 0, bonus: 0 });
    row.secondBonusPick = 3;
    expect(await settle(row, 1, 2)).toEqual({ match: 0, bonus: 3 });
  });

  it('recalculates corrected specials, skips refunded effects and preserves classic scoring', async () => {
    const rows = [prediction('sniper'), prediction('bonus_boost'), prediction('triple'), prediction('precision')];
    Object.assign(rows[2].fixture, { gameweek: 18, scoringVersion: 'classic' });
    rows[3].fixture.bonusDeferred = true;
    vi.spyOn(Prediction, 'findAll').mockResolvedValue(rows);
    expect(await Prediction.recalculateAllPoints()).toBe(4);
    expect(rows.map(row => row.points)).toEqual([16, 13, 7, 7]);
    rows[0].fixture.awayScore = rows[1].fixture.awayScore = 0;
    expect(await Prediction.recalculateAllPoints()).toBe(2);
    expect(rows.map(row => row.points)).toEqual([2, 2, 7, 7]);
    expect(await Prediction.recalculateAllPoints()).toBe(0);
  });
});
