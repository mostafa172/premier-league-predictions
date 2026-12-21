import { afterEach, expect, it, vi } from 'vitest';
import { Op } from 'sequelize';
import { Fixture, Prediction, User } from '../src/models';
import { predictionsController } from '../src/controllers/predictions.controller';

afterEach(() => vi.restoreAllMocks());

it('limits rival picks to started fixtures and totals only settled points', async () => {
  vi.spyOn(User, 'findByPk').mockResolvedValue({ id: 2, username: 'Rival' } as User);
  const tomorrow = new Date(Date.now() + 86400000);
  vi.spyOn(Fixture, 'findAll').mockResolvedValue([
    { id: 1, status: 'finished' },
    { id: 2, status: 'live' },
    { id: 3, status: 'upcoming', matchDate: tomorrow },
    { id: 4, status: 'upcoming', matchDate: new Date(Date.now() - 10000) },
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
    where: { [Op.or]: [
      { userId: 1, fixtureId: [1, 2, 3, 4] },
      { userId: 2, fixtureId: [1, 2, 4] }
    ] }
  }));
  const data = res.json.mock.calls[0][0].data;
  expect(data).toMatchObject({ viewerPoints: 14, totalPoints: 3, revealedFixtureIds: [1, 2, 4] });
  expect(data.viewerPredictions).toHaveLength(2);
  expect(data.predictions).toHaveLength(2);
});
