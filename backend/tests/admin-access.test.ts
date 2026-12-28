import type { Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/config/database';
import { requireAdmin } from '../src/middleware/admin.middleware';
import type { AuthenticatedRequest } from '../src/middleware/auth.middleware';

describe('admin access', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  const request = { user: { id: 7, isAdmin: true, is_admin: true } } as AuthenticatedRequest;
  const response = () => ({
    status: vi.fn().mockReturnThis(), json: vi.fn()
  }) as unknown as Response;

  it('rechecks the same token after demotion or account deletion', async () => {
    const db = vi.spyOn(pool, 'query')
      .mockResolvedValueOnce({ rowCount: 1 } as never)
      .mockResolvedValueOnce({ rowCount: 0 } as never);
    const next = vi.fn();
    const res = response();
    await requireAdmin(request, res, next);
    expect(next).toHaveBeenCalledOnce();
    await requireAdmin(request, res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(db).toHaveBeenCalledTimes(2);
    expect(db).toHaveBeenCalledWith(expect.stringMatching(/FROM users WHERE id = \$1 AND is_admin/i), [7]);
  });

  it('fails closed when the role lookup fails', async () => {
    vi.spyOn(pool, 'query').mockRejectedValue(new Error('offline'));
    const next = vi.fn();
    const res = response();
    await requireAdmin(request, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
  });

  it('rejects anonymous and ordinary users without querying the database', async () => {
    const db = vi.spyOn(pool, 'query');
    const res = response();
    const next = vi.fn();
    await requireAdmin({} as AuthenticatedRequest, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    await requireAdmin({ user: { id: 8, isAdmin: false } } as AuthenticatedRequest, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
    expect(db).not.toHaveBeenCalled();
  });
});
