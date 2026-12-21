import { EventEmitter } from 'node:events';
import { Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/config/database';
import { audit, auditRequest } from '../src/middleware/audit.middleware';
import { browserActivity, listAuditEvents } from '../src/controllers/audit.controller';

function request() {
  const req = { user: { id: 7 }, params: { id: '14' }, query: {} } as unknown as Request;
  const res = Object.assign(new EventEmitter(), {
    locals: {}, statusCode: 200, writableFinished: true,
    setHeader: vi.fn(), sendStatus: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn()
  }) as unknown as Response;
  auditRequest(req, res, vi.fn());
  return { req, res };
}

describe('audit request lifecycle', () => {
  afterEach(() => vi.restoreAllMocks());

  it('records one failure with its request ID even when finish is followed by close', () => {
    const query = vi.spyOn(pool, 'query').mockResolvedValue(undefined);
    const { req, res } = request();
    audit('predictions.update')(req, res, vi.fn());
    res.statusCode = 403;
    res.emit('finish');
    res.emit('close');
    expect(query).toHaveBeenCalledTimes(1);
    expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', res.locals.requestId);
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      res.locals.requestId, 'api', 'predictions.update', 'failure', 7, 403,
      expect.any(Number), { predictionId: 14 }
    ]);
  });

  it('distinguishes disconnected requests from successful responses', () => {
    const query = vi.spyOn(pool, 'query').mockResolvedValue(undefined);
    const { res } = request();
    Object.assign(res, { writableFinished: false });
    res.emit('close');
    expect(query).toHaveBeenCalledWith(expect.any(String), expect.arrayContaining(['aborted']));
  });

  it('rejects invented browser actions and ignores injected identity and payload fields', () => {
    const query = vi.spyOn(pool, 'query').mockResolvedValue(undefined);
    const { req, res } = request();
    req.body = { action: 'admin.promote_user' };
    browserActivity(req, res, vi.fn());
    expect(res.sendStatus).toHaveBeenCalledWith(400);
    req.body = { action: 'leagues.code_copied', actorId: 5, leagueId: 1, joinCode: 'private' };
    browserActivity(req, res, vi.fn());
    res.emit('finish');
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      res.locals.requestId, 'browser', 'leagues.code_copied', 'success', 7, 200,
      expect.any(Number), {}
    ]);
  });

  it('denies access after an admin loses privileges even with an old token', async () => {
    const query = vi.spyOn(pool, 'query').mockResolvedValue({ rowCount: 0 } as never);
    const { req, res } = request();
    await listAuditEvents(req, res, vi.fn());
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
