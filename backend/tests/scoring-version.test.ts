import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import { FixturesController } from '../src/controllers/fixtures.controller';
import { Fixture, FixtureStatus } from '../src/models/Fixture';
import { Prediction } from '../src/models/Prediction';
import { versionForGameweek } from '../src/services/scoring';

vi.mock('../src/services/bonuses/settlement', () => ({ markSettled: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

type Score = readonly [number, number];

function settledPick(gameweek: number, pick: Score, result: Score, isDouble: boolean) {
  const prediction = Prediction.build({
    userId: 1, fixtureId: 100 + gameweek, predictedHomeScore: pick[0],
    predictedAwayScore: pick[1], isDouble, points: 0,
  }, { isNewRecord: false });
  prediction.fixture = {
    id: prediction.fixtureId, gameweek, scoringVersion: gameweek <= 18 ? 'classic' : 'gw19',
    homeScore: result[0], awayScore: result[1], status: FixtureStatus.FINISHED,
  };
  vi.spyOn(prediction, 'update').mockImplementation(async values => {
    if (typeof values.points !== 'number') throw new Error('Expected a numeric points update');
    prediction.points = values.points;
    return prediction;
  });
  return prediction;
}

describe('scoring by fixture gameweek', () => {
  it('rescores an admin gameweek edit across the boundary even without a score edit', async () => {
    const row = settledPick(18, [1, 1], [1, 1], false);
    row.points = 8;
    const fixture = row.fixture;
    // Mimic PostgreSQL returning the regenerated version on a gameweek update.
    fixture.update = async ({ gameweek }: { gameweek: number }) => {
      Object.assign(fixture, { gameweek, scoringVersion: versionForGameweek(gameweek) });
    };
    vi.spyOn(Fixture, 'findByPk').mockResolvedValue(fixture);
    vi.spyOn(Prediction, 'findAll').mockResolvedValue([row]);
    const controller = new FixturesController();
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    for (const [gameweek, expected] of [[19, 7], [18, 8]]) {
      const req = { params: { id: String(fixture.id) }, body: { gameweek } };
      await controller.updateFixture(req as unknown as Parameters<typeof controller.updateFixture>[0], res);
      expect(res.status).toHaveBeenLastCalledWith(200);
      expect(row.points).toBe(expected);
    }
  });

  it('uses the assigned week for fixtures without a persisted version', async () => {
    for (let week = 1; week <= 38; week++) {
      const row = settledPick(week, [3, 1], [3, 0], false);
      delete row.fixture.scoringVersion;
      await row.calculateAndUpdatePoints();
      expect(row.points).toBe(week < 19 ? 1 : 2);
    }
    for (const invalid of [0, 18.5, 39, NaN]) {
      expect(() => versionForGameweek(invalid)).toThrow('assigned gameweek');
    }
  });

  const examples: { pick: Score; result: Score; classic: number; gw19: number }[] = [
    { pick: [0, 0], result: [0, 0], classic: 8, gw19: 7 },
    { pick: [2, 2], result: [1, 1], classic: 4, gw19: 3 },
    { pick: [3, 1], result: [3, 0], classic: 1, gw19: 2 },
    { pick: [2, 1], result: [0, 1], classic: 0, gw19: 1 },
    { pick: [0, 2], result: [0, 2], classic: 7, gw19: 7 },
    { pick: [2, 3], result: [0, 1], classic: 3, gw19: 3 },
    { pick: [3, 1], result: [0, 2], classic: 0, gw19: 0 },
  ];

  it.each(examples)('scores $pick against $result on both sides of GW19', async row => {
    for (const isDouble of [false, true]) {
      for (const gameweek of [18, 19]) {
        const prediction = settledPick(gameweek, row.pick, row.result, isDouble);
        await prediction.calculateAndUpdatePoints();
        const base = gameweek === 18 ? row.classic : row.gw19;
        expect(prediction.points).toBe(base * (isDouble ? 2 : 1));
      }
    }
  });

  it('keeps both versions through full recalculation and a late GW18 correction', async () => {
    const rows = [1, 18, 19, 38].map(week => settledPick(week, [1, 1], [0, 0], true));
    const find = vi.spyOn(Prediction, 'findAll').mockResolvedValue(rows);
    const points = () => rows.map(row => row.points);

    expect(await Prediction.recalculateAllPoints()).toBe(4);
    // Guard against a mock masking a missing field in the real database query.
    expect(find).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.arrayContaining([expect.objectContaining({
        as: 'fixture', attributes: expect.arrayContaining(['scoringVersion']),
      })]),
    }));
    expect(points()).toEqual([8, 8, 6, 6]);

    const delayed = rows[1];
    delayed.fixture.homeScore = delayed.fixture.awayScore = 1;
    await delayed.calculateAndUpdatePoints();
    expect(points()).toEqual([8, 16, 6, 6]);

    rows[2].fixture.homeScore = rows[2].fixture.awayScore = 1;
    expect(await Prediction.recalculateAllPoints()).toBe(1);
    expect(points()).toEqual([8, 16, 14, 6]);
    expect(await Prediction.recalculateAllPoints()).toBe(0);
  });
});
