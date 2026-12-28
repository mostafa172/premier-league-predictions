import { afterEach, describe, expect, it, vi } from 'vitest';
import { FixtureStatus } from '../src/models/Fixture';
import { Prediction } from '../src/models/Prediction';

afterEach(() => vi.restoreAllMocks());

function pick(userId: number, home: number, away: number, isDouble = false) {
  const prediction = Prediction.build({
    userId, fixtureId: 180, predictedHomeScore: home, predictedAwayScore: away, isDouble,
  }, { isNewRecord: false });
  prediction.points = 0;
  // Persist changes in memory so a second settlement sees the previous award.
  vi.spyOn(prediction, 'update').mockImplementation(async values => {
    if (typeof values.points !== "number") throw new Error("Expected a numeric points update");
    prediction.points = values.points;
    return prediction;
  });
  return prediction;
}

describe('classic settlement through GW18', () => {
  it('loads the fixture and replaces a doubled award after a correction only once', async () => {
    const prediction = pick(1, 3, 1, true);
    const fixture = { id: 180, gameweek: 18, status: FixtureStatus.FINISHED, homeScore: 3, awayScore: 1 };
    vi.spyOn(prediction, 'reload').mockImplementation(async () => {
      prediction.fixture = fixture;
      return prediction;
    });

    await prediction.calculateAndUpdatePoints();
    expect(prediction.points).toBe(14);
    await prediction.calculateAndUpdatePoints();
    expect(prediction.update).toHaveBeenCalledTimes(1);

    fixture.awayScore = 0;
    await prediction.calculateAndUpdatePoints();
    expect(prediction.points).toBe(2); // Winner only, no team-goals bonus.
    await prediction.calculateAndUpdatePoints();
    expect(prediction.update).toHaveBeenCalledTimes(2);
  });

  it.each([
    [FixtureStatus.UPCOMING, 0, 0],
    [FixtureStatus.LIVE, 0, 0],
    [FixtureStatus.FINISHED, null, 0],
    [FixtureStatus.FINISHED, 0, null],
  ])('skips %s fixtures with score %s–%s', async (status, homeScore, awayScore) => {
    const prediction = pick(1, 0, 0);
    prediction.fixture = { id: 180, gameweek: 18, status, homeScore, awayScore };
    await prediction.calculateAndUpdatePoints();
    expect(prediction.update).not.toHaveBeenCalled();
  });

  it('recalculates only changed awards, including draws, doubles and corrections to zero', async () => {
    const fixture = { id: 180, gameweek: 18, status: FixtureStatus.FINISHED, homeScore: 0, awayScore: 0 };
    const predictions = [pick(1, 0, 0, true), pick(2, 1, 1), pick(3, 2, 1)];
    for (const prediction of predictions) prediction.fixture = fixture;
    const find = vi.spyOn(Prediction, 'findAll').mockResolvedValue(predictions);
    const points = () => predictions.map(prediction => prediction.points);

    expect(await Prediction.recalculateAllPoints()).toBe(2);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.arrayContaining([expect.objectContaining({
        as: 'fixture', where: expect.objectContaining({ status: FixtureStatus.FINISHED }),
      })]),
    }));
    expect(points()).toEqual([16, 4, 0]);
    expect(await Prediction.recalculateAllPoints()).toBe(0);

    fixture.homeScore = 1;
    expect(await Prediction.recalculateAllPoints()).toBe(3);
    expect(points()).toEqual([0, 0, 3]);
    expect(await Prediction.recalculateAllPoints()).toBe(0);
    expect(predictions.map(p => vi.mocked(p.update).mock.calls.length)).toEqual([2, 2, 1]);
  });
});
