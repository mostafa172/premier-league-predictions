import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { errorSummary } from '../src/controllers/monitor.controller';
import { browserActivity } from '../src/controllers/audit.controller';
import { eventDetails } from '../src/services/audit';
import { pool } from '../src/config/database';

const response = () => ({
  setHeader: vi.fn(), sendStatus: vi.fn(), json: vi.fn(), locals: {},
  status: vi.fn().mockReturnThis(), end: vi.fn()
}) as unknown as Response;

describe('error monitoring', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('only accepts fixed reporting windows', async () => {
    const res = response();
    const db = vi.spyOn(pool, 'query');
    await errorSummary({ query: { period: '999' } } as unknown as Request, res, vi.fn());
    expect(res.sendStatus).toHaveBeenCalledWith(400);
    expect(db).not.toHaveBeenCalled();
  });

  it('rechecks current admin access before querying incidents', async () => {
    const res = response();
    const db = vi.spyOn(pool, 'query').mockResolvedValue({ rowCount: 0 } as never);
    await errorSummary({ query: {}, user: { id: 4 } } as unknown as Request, res, vi.fn());
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(db).toHaveBeenCalledTimes(1);
  });

  it('labels client errors as reports and strips private data and paths', () => {
    const res = response();
    browserActivity({ body: { action: 'error.type', page: 'leagues', message: 'private' } } as Request, res, vi.fn());
    expect(res.locals).toMatchObject({ clientFailure: true, browser: true });
    expect(eventDetails(res.locals)).toEqual({ page: 'leagues' });
    expect(eventDetails({ page: 'leagues/secret-code', stack: 'private' })).toEqual({});
  });
});
