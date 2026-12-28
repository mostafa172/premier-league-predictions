import { afterEach, expect, it, vi } from 'vitest';
import { sequelize } from '../src/config/sequelize';
import { Op } from 'sequelize';
import { Fixture, Prediction, User } from '../src/models';
import { predictionsController } from '../src/controllers/predictions.controller';

afterEach(() => vi.restoreAllMocks());

it('limits rival picks to started fixtures and totals only settled points', async () => {
  vi.spyOn(sequelize, 'query').mockResolvedValue([] as never);
  vi.spyOn(User, 'findByPk').mockResolvedValue({ id: 2, username: 'Rival' } as User);
  const tomorrow = new Date(Date.now() + 86400000);
  vi.spyOn(Fixture, 'findAll').mockResolvedValue([
    { id: 1, status: 'finished' },
    { id: 2, status: 'live' },
    { id: 3, status: 'upcoming', matchDate: tomorrow },
    { id: 4, status: 'upcoming', matchDate: new Date(Date.now() - 10000) },
    { id: 5, status: 'upcoming', bonusDeferred: true, matchDate: new Date(0) },
  ] as Fixture[]);
  const picks = vi.spyOn(Prediction, 'findAll').mockResolvedValue([
    { userId: 1, fixtureId: 1, points: 14, isDouble: true },
    { userId: 1, fixtureId: 3, points: 0 },
    { userId: 2, fixtureId: 1, points: 3 },
    { userId: 2, fixtureId: 2, points: 1 },
  ] as Prediction[]);
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  await predictionsController.getOtherUserPredictions({
    params: { userId: '2', gameweek: '16' }, user: { id: 1 }
  } as any, res as any);
  expect(picks).toHaveBeenCalledWith(expect.objectContaining({
    attributes: expect.arrayContaining(['bonusPick', 'bonusPoints']),
    where: { [Op.or]: [
      { userId: 1, fixtureId: [1, 2, 3, 4, 5] },
      { userId: 2, fixtureId: [1, 2, 4] }
    ] }
  }));
  const data = res.json.mock.calls[0][0].data;
  expect(data).toMatchObject({ viewerPoints: 14, totalPoints: 3, revealedFixtureIds: [1, 2, 4] });
  expect(data.awards).toEqual([]);
  expect(data.viewerPredictions).toHaveLength(2);
  expect(data.predictions).toHaveLength(2);
});

it('adds each settled trophy once to the correct player and leaves fixture scores unchanged', async () => {
  vi.spyOn(User, 'findByPk').mockResolvedValue({id: 2, username: 'Rival'} as User);
  vi.spyOn(sequelize, 'query').mockResolvedValue([
    {userId: 1, awards: [{trophy: 'sharpshooter', points: 3}, {trophy: 'bonus_expert', points: 2}]},
    {userId: 2, awards: [{trophy: 'oracle', points: 2}]},
  ] as never);
  const fixtures = Array.from({length: 8}, (_, i) => ({id: i+1, status: 'finished'} as Fixture));
  vi.spyOn(Fixture, 'findAll').mockResolvedValue(fixtures);
  vi.spyOn(Prediction, 'findAll').mockResolvedValue(fixtures.flatMap(f => [
    {userId: 1, fixtureId: f.id, points: f.id <= 4 ? 10 : 0},
    {userId: 2, fixtureId: f.id, points: 1},
  ] as Prediction[]));
  const res = {status: vi.fn().mockReturnThis(), json: vi.fn()};
  await predictionsController.getOtherUserPredictions({
    params: {userId: '2', gameweek: '19'}, user: {id: 1}
  } as any, res as any);
  const data = res.json.mock.calls[0][0].data;
  expect(data).toMatchObject({viewerPoints: 45, totalPoints: 10});
  expect(data.awards).toEqual([{trophy: 'oracle', points: 2}]);
  expect(data.viewerAwards).toHaveLength(2);
  expect(data.viewerPredictions[0].points).toBe(10);
});

it('binds rank history to the authenticated player and rejects anonymous access', async () => {
  const query = vi.spyOn(sequelize, 'query').mockResolvedValue([] as never);
  const res = {status: vi.fn().mockReturnThis(), json: vi.fn()};
  await predictionsController.getHistory({} as any, res as any);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(query).not.toHaveBeenCalled();
  await predictionsController.getHistory({user: {id: 6}, query: {userId: '2'}} as any, res as any);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM rank_history'),
    expect.objectContaining({replacements: {userId: 6}}));
});
