import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import { Transaction } from 'sequelize';
import { predictionsController } from '../src/controllers/predictions.controller';
import type { AuthenticatedRequest } from '../src/middleware/auth.middleware';
import { Fixture, Prediction, User, sequelize } from '../src/models';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const publishedAt = '2026-12-30T22:30:00.000Z';
const scores = { homeScore: 3, awayScore: 1 };
const create = { fixtureId: 19, ...scores, bonusPublishedAt: publishedAt };
const transaction = { LOCK: Transaction.LOCK } as Transaction;

function setup(operation: 'createPrediction' | 'updatePrediction' | 'deletePrediction') {
  const future = new Date(Date.now() + 3600000);
  const fixture = {
    id: 19, gameweek: 19, status: 'upcoming', matchDate: future, deadline: future,
    bonusDeferred: false, bonusMenu: { publishedAt, choices: [1, 2, 3].map(points => ({ points })) },
  };
  const pick = Prediction.build({
    id: 88, userId: 6, fixtureId: 19, predictedHomeScore: 2, predictedAwayScore: 0,
    isDouble: true, bonusPick: 2,
  });
  const update = vi.spyOn(pick, 'update').mockImplementation(async values => Object.assign(pick, values));
  const destroy = vi.spyOn(pick, 'destroy').mockResolvedValue();
  vi.spyOn(sequelize, 'transaction').mockImplementation((async (run: (t: Transaction) => Promise<unknown>) =>
    run(transaction)) as typeof sequelize.transaction);
  vi.spyOn(User, 'findByPk').mockResolvedValue({ id: 6 } as User);
  vi.spyOn(Fixture, 'findByPk').mockResolvedValue(fixture as Fixture);
  const existing = vi.spyOn(Prediction, 'findOne').mockResolvedValue(operation === 'createPrediction' ? null : pick);
  const doubles = vi.spyOn(Prediction, 'findAll').mockResolvedValue([]);
  const clear = vi.spyOn(Prediction, 'update').mockResolvedValue([1]);
  const insert = vi.spyOn(Prediction, 'create').mockImplementation(async values => Object.assign(pick, values));
  const send = async (body: Record<string, unknown> = {}, authenticated = true) => {
    const req = { body, params: { id: '88' }, user: authenticated ? { id: 6 } : undefined };
    const res = { locals: {}, status: vi.fn().mockReturnThis(), json: vi.fn() };
    await predictionsController[operation](req as unknown as AuthenticatedRequest, res as unknown as Response);
    return { status: res.status.mock.calls[0]?.[0] ?? 200, body: res.json.mock.calls[0][0], audit: res.locals };
  };
  return { fixture, update, destroy, existing, doubles, clear, insert, send };
}

describe('prediction bonus writes', () => {
  it('saves one published tier with a regular double and ignores client-supplied awards', async () => {
    const { insert, send } = setup('createPrediction');
    const result = await send({ ...create, bonusPick: 3, bonusPublishedAt: publishedAt,
      isDouble: true, points: 200, bonusPoints: 100, userId: 2 });
    expect(insert).toHaveBeenCalledWith({
      userId: 6, fixtureId: 19, predictedHomeScore: 3, predictedAwayScore: 1, bonusPick: 3, isDouble: true,
    }, { transaction });
    expect(result.body.data).toMatchObject({ bonusPick: 3, isDouble: true, bonusPoints: 0, points: 0 });
  });

  it('requires a menu version even for single-fixture bonus writes', async () => {
    const { send, update } = setup('updatePrediction');
    expect((await send({bonusPick: 1})).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it('keeps existing scores and 2× on bonus changes and keeps a bonus on legacy score edits', async () => {
    const { send, update, clear } = setup('updatePrediction');
    expect((await send({ bonusPick: 1, bonusPublishedAt: publishedAt })).body.data).toMatchObject({
      predictedHomeScore: 2, predictedAwayScore: 0, bonusPick: 1, isDouble: true,
    });
    expect((await send(scores)).body.data).toMatchObject({ bonusPick: 1, isDouble: true });
    expect((await send({ bonusPick: null })).body.data).toMatchObject({ bonusPick: null, isDouble: true });
    expect(update).toHaveBeenLastCalledWith({ bonusPick: null }, { transaction });
    expect(clear).not.toHaveBeenCalled();
  });

  it('allows score predictions before the optional menu is published', async () => {
    const { fixture, send } = setup('createPrediction');
    Object.assign(fixture, { bonusMenu: null });
    expect((await send(create)).body.data).toMatchObject({ isDouble: false, bonusPick: null });
  });

  it('cannot attach a second pick by creating a duplicate prediction', async () => {
    const { existing, send, insert, clear } = setup('createPrediction');
    existing.mockResolvedValue({ id: 88 } as Prediction);
    expect(await send({ ...create, bonusPick: 1, isDouble: true }))
      .toMatchObject({ status: 400, audit: { reason: 'duplicate_pick' } });
    expect(insert).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it.each([0, 4, '2', true, [1, 3], 1.5, { points: 3 }])('rejects invalid tier %j', async bonusPick => {
    const { send, insert } = setup('createPrediction');
    expect(await send({ ...create, bonusPick })).toMatchObject({ status: 400, audit: { reason: 'invalid_bonus' } });
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([
    { gameweek: 18 }, { bonusMenu: null }, { bonusMenu: { choices: [{ points: 1 }] } },
    { bonusMenu: { publishedAt: 'new', choices: [{ points: 2 }] } },
  ])('rejects absent or changed offers before moving 2×', async patch => {
    const { send, fixture, clear, update, doubles } = setup('updatePrediction');
    Object.assign(fixture, patch);
    expect((await send({ isDouble: true, bonusPick: 2, bonusPublishedAt: publishedAt })).status).toBe(400);
    expect(doubles).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    { homeScore: 0.5 }, { homeScore: null }, { awayScore: -1 }, { awayScore: 21 },
    { homeScore: '1' }, { isDouble: 'true' },
  ])('rejects malformed prediction input %j', async patch => {
    const { send, insert } = setup('createPrediction');
    expect((await send({ ...create, ...patch })).status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });

  it('requires both scores for new predictions and for any score change', async () => {
    expect((await setup('createPrediction').send({ fixtureId: 19, bonusPick: 2 })).status).toBe(400);
    expect((await setup('updatePrediction').send({ homeScore: 2, bonusPick: 2 })).status).toBe(400);
  });

  it.each(['createPrediction', 'updatePrediction', 'deletePrediction'] as const)(
    'enforces authentication, postponement and both lock times on %s', async operation => {
      vi.useFakeTimers();
      const { send, fixture, insert, update, destroy } = setup(operation);
      const body = { ...create, bonusPick: 1 };
      expect((await send(body, false)).status).toBe(401);
      const original = { ...fixture };
      for (const patch of [{ deadline: new Date() }, { matchDate: new Date() },
        { bonusDeferred: true }, { status: 'live' }, { status: 'finished' }]) {
        Object.assign(fixture, original, patch);
        expect((await send(body)).status).toBe(400);
      }
      expect(insert).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(destroy).not.toHaveBeenCalled();
    });

  it.each(['updatePrediction', 'deletePrediction'] as const)('restricts %s to the owner', async operation => {
    const { existing, send } = setup(operation);
    existing.mockResolvedValue(null);
    expect((await send({ bonusPick: 2, userId: 7 })).status).toBe(404);
    expect(existing).toHaveBeenCalledWith({ where: { id: 88, userId: 6 }, transaction });
  });

  it('deletes an open pick in the same transaction as the fixture check', async () => {
    const { send, destroy } = setup('deletePrediction');
    expect((await send()).status).toBe(200);
    expect(destroy).toHaveBeenCalledWith({ transaction });
  });

  it('does not move a locked double while saving a bonus', async () => {
    const { send, doubles, clear, insert } = setup('createPrediction');
    doubles.mockResolvedValue([{ fixture: { status: 'live' } }] as Prediction[]);
    expect(await send({ ...create, bonusPick: 1, isDouble: true }))
      .toMatchObject({ status: 400, audit: { reason: 'double_locked' } });
    expect(clear).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('moves a double away from a postponed fixture after its original deadline', async () => {
    const { send, doubles, clear } = setup('createPrediction');
    doubles.mockResolvedValue([{ id: 75, fixture: {
      status: 'upcoming', bonusDeferred: true, matchDate: new Date(0), deadline: new Date(0),
    } }] as Prediction[]);
    expect((await send({ ...create, bonusPick: 1, isDouble: true })).status).toBe(200);
    expect(clear).toHaveBeenCalledWith({ isDouble: false }, expect.objectContaining({ transaction }));
  });

  it('maps a stale database write to a safe error and keeps both double writes in one transaction', async () => {
    const { send, doubles, clear, fixture, insert } = setup('createPrediction');
    doubles.mockResolvedValue([{ id: 75, fixture }] as Prediction[]);
    insert.mockRejectedValue({ parent: { code: '23514', constraint: 'bonus_pick_allowed' } });
    expect(await send({ ...create, bonusPick: 1, isDouble: true }))
      .toMatchObject({ status: 400, audit: { reason: 'invalid_bonus' } });
    expect(clear).toHaveBeenCalledWith({ isDouble: false }, expect.objectContaining({ transaction }));
    expect(insert).toHaveBeenCalledWith(expect.anything(), { transaction });
  });
});

it('limits the user gameweek total to settled fixtures and counts the combined points once', async () => {
  const query = vi.spyOn(sequelize, 'query').mockResolvedValue([{ totalPoints: '17' }] as never);
  const req = { params: { gameweek: '19' }, user: { id: 6 } };
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  await predictionsController.getUserGameweekTotal(req as unknown as AuthenticatedRequest, res as unknown as Response);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM weekly_scores'),
    expect.objectContaining({ replacements: { userId: 6, gameweek: 19 } }));
  expect(query.mock.calls[0][0]).toContain('total_points');
  expect(res.json).toHaveBeenCalledWith({ success: true, data: { gameweek: 19, totalPoints: 17 } });
});
