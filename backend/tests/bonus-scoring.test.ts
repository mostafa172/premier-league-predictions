import { afterEach, describe, expect, it, vi } from 'vitest';
import { FixtureStatus } from '../src/models/Fixture';
import { Prediction } from '../src/models/Prediction';
import type { BonusChoice } from '../src/services/bonuses/choices';
import { pool } from '../src/config/database';
import { retryPendingSettlements } from '../src/services/bonuses/settlement';

afterEach(() => vi.restoreAllMocks());

// The tier, not the order of choices in a response, identifies a pick.
const choices: BonusChoice[] = [
  { kind: 'total_exact', threshold: 3, points: 3, probability: .21 },
  { kind: 'both_score', points: 2, probability: .42 },
  { kind: 'team_at_least', side: 'home', threshold: 1, points: 1, probability: .69 },
];

function prediction(bonusPick: BonusChoice['points'] | null, isDouble = false) {
  const row = Prediction.build({
    fixtureId: 42, userId: 1, predictedHomeScore: 2, predictedAwayScore: 1,
    bonusPick, isDouble, points: 0, bonusPoints: 0,
  }, { isNewRecord: false });
  row.fixture = {
    id: 42, gameweek: 19, scoringVersion: 'gw19', status: FixtureStatus.FINISHED,
    homeScore: 2, awayScore: 1, bonusMenu: { choices },
  };
  vi.spyOn(row, 'update').mockImplementation(async patch => Object.assign(row, patch));
  return row;
}

describe('regular bonus settlement', () => {
  it('keeps a new prediction optional and unscored', () => {
    const row = Prediction.build({ fixtureId: 42, userId: 1, predictedHomeScore: 0, predictedAwayScore: 0 });
    expect(row.bonusPick).toBeNull();
    expect(row.bonusPoints).toBe(0);
  });

  it.each([null, 1, 2, 3] as const)('adds only the selected tier %s after the weekly double', async pick => {
    const row = prediction(pick, true);
    await row.calculateAndUpdatePoints();
    expect(row.points).toBe(14 + (pick ?? 0));
    expect(row.bonusPoints).toBe(pick ?? 0);
    await row.calculateAndUpdatePoints();
    expect(row.update).toHaveBeenCalledOnce();
  });

  it('can earn a bonus with zero match points and lose it after a correction', async () => {
    const row = prediction(3, true);
    row.fixture.homeScore = 1;
    row.fixture.awayScore = 2;
    await row.calculateAndUpdatePoints();
    expect([row.points, row.bonusPoints]).toEqual([3, 3]);
    row.fixture.awayScore = 3;
    await row.calculateAndUpdatePoints();
    expect([row.points, row.bonusPoints]).toEqual([0, 0]);
  });

  it('rewrites a changed breakdown even when the total stays the same', async () => {
    const row = prediction(1);
    row.fixture.bonusMenu = { choices: [{ kind: 'clean_sheet', side: 'home', points: 1 }] };
    row.fixture.awayScore = 0;
    await row.calculateAndUpdatePoints();
    expect([row.points, row.bonusPoints]).toEqual([3, 1]);
    row.fixture.homeScore = 3;
    row.fixture.awayScore = 2;
    await row.calculateAndUpdatePoints();
    expect([row.points, row.bonusPoints]).toEqual([3, 0]);
  });

  it('recalculates from the published menu and skips ineligible bonuses', async () => {
    const rows = Array.from({ length: 5 }, () => prediction(2));
    Object.assign(rows[1].fixture, { scoringVersion: 'classic', gameweek: 18 });
    rows[2].fixture.bonusMenu = null;
    rows[3].fixture.bonusDeferred = true;
    rows[4].fixture.bonusMenu = { choices: [choices[0]] };
    const find = vi.spyOn(Prediction, 'findAll').mockResolvedValue(rows);
    expect(await Prediction.recalculateAllPoints()).toBe(5);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.arrayContaining([expect.objectContaining({
        as: 'fixture', attributes: expect.arrayContaining(['bonusMenu', 'bonusDeferred']),
      })]),
    }));
    expect(rows.map(row => row.bonusPoints)).toEqual([2, 0, 0, 0, 0]);
    expect(rows.map(row => row.points)).toEqual([9, 7, 7, 7, 7]);
    expect(await Prediction.recalculateAllPoints()).toBe(0);
  });
});

describe('half-based settlement', () => {
  const firstHalfBlank: BonusChoice = {
    kind: 'half_goalless', half: 'first', points: 3, probability: .23,
  };

  it('scores the match immediately, distinguishes a missing half from 0–0 and accepts later corrections', async () => {
    const row = prediction(3, true);
    row.fixture.bonusMenu = { choices: [firstHalfBlank, ...choices.slice(1)] };
    row.special = 'bonus_boost';
    await row.calculateAndUpdatePoints();
    expect([row.points, row.bonusPoints]).toEqual([14, 0]);
    row.fixture.halftimeHome = 0;
    await row.calculateAndUpdatePoints();
    expect(row.update).toHaveBeenCalledOnce();
    row.fixture.halftimeAway = 0;
    await row.calculateAndUpdatePoints();
    expect([row.points, row.bonusPoints]).toEqual([20, 6]);
    row.fixture.halftimeHome = 1;
    await row.calculateAndUpdatePoints();
    await row.calculateAndUpdatePoints();
    expect([row.points, row.bonusPoints]).toEqual([14, 0]);
    expect(row.update).toHaveBeenCalledTimes(3);
  });

  it('keeps full-time rewards independently and uses regulation minus halftime on recalculation', async () => {
    const row = prediction(2);
    row.secondBonusPick = 3;
    const secondHalf: BonusChoice = {
      kind: 'half_at_least', half: 'second', threshold: 2, points: 3, probability: .28,
    };
    row.fixture.bonusMenu = { choices: [secondHalf, ...choices.slice(1)] };
    const find = vi.spyOn(Prediction, 'findAll').mockResolvedValue([row]);
    expect(await Prediction.recalculateAllPoints()).toBe(1);
    expect([row.points, row.bonusPoints]).toEqual([9, 2]);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({
      include: [expect.objectContaining({
        attributes: expect.arrayContaining(['halftimeHome', 'halftimeAway']),
      })],
    }));
    Object.assign(row.fixture, { halftimeHome: 1, halftimeAway: 0 });
    expect(await Prediction.recalculateAllPoints()).toBe(1);
    expect([row.points, row.bonusPoints]).toEqual([12, 5]);
    row.fixture.halftimeAway = 1;
    expect(await Prediction.recalculateAllPoints()).toBe(1);
    expect([row.points, row.bonusPoints]).toEqual([9, 2]);
  });

  it.each([null, 0, 1])('guards retry acknowledgement against changes to a %s–0 split', async home => {
    const away = home == null ? null : 0;
    const sql = vi.spyOn(pool, 'query').mockResolvedValue({
      rows: [{ id: 42, home_score: 2, away_score: 1, halftime_home: home, halftime_away: away }],
    } as never);
    const row = prediction(3);
    Object.assign(row.fixture, {
      halftimeHome: home, halftimeAway: away, bonusMenu: { choices: [firstHalfBlank] },
    });
    vi.spyOn(Prediction, 'findAll').mockResolvedValue([row]);
    await retryPendingSettlements();
    expect(row.bonusPoints).toBe(home === 0 ? 3 : 0);
    expect(sql).toHaveBeenCalledWith(expect.stringMatching(/halftime_home IS NOT DISTINCT FROM \$4\s+AND halftime_away IS NOT DISTINCT FROM \$5/),
      [42, 2, 1, home, away]);
  });
});
