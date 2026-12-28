import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { pool } from '../src/config/database';
import { changeBonusMenu } from '../src/controllers/bonus-menus.controller';
import { chooseBonuses } from '../src/services/bonuses/choices';

const before = chooseBonuses(1, 1, 'first', new Map());
const after = chooseBonuses(2, 1, 'next', new Map());
vi.mock('../src/services/bonuses/publication', () => ({
  forecastInputs: async () => ({rows: [], ids:new Map()}),
  planBonuses: () => new Map([[8, after]])
}));
afterEach(() => vi.restoreAllMocks());

async function run(publish: boolean, options: {
  protected?: boolean; expired?: boolean; auditFailure?: boolean; choices?: unknown[]; publishedAt?: string
} = {}) {
  const query = vi.fn(async (sql: string, _values?: unknown[]) => {
    if (sql.includes('SELECT f.gameweek')) return { rows: options.protected ? [] : [
      {gameweek:19, menu:{publishedAt:'current', choices:before},home:'Home',away:'Away'}
    ] };
    if (sql.includes('UPDATE fixtures')) return {rowCount:options.expired ? 0 : 1, rows:[{bonus_menu:{choices:after}}]};
    if (sql.includes('INSERT INTO audit_events') && options.auditFailure) throw new Error('unavailable');
    return {};
  });
  const release = vi.fn();
  vi.spyOn(pool, 'connect').mockImplementation((async () => ({query,release})) as any);
  const req = {params:{fixtureId:'8'},user:{id:7},body:{gameweek:19, attempt:1,
    publishedAt:options.publishedAt ?? 'current', choices:options.choices ?? after}};
  const res = {setHeader:vi.fn(),locals:{requestId:'test'},status:vi.fn().mockReturnThis(),json:vi.fn()};
  await changeBonusMenu(publish)(req as unknown as Request, res as unknown as Response, vi.fn());
  expect(release).toHaveBeenCalled();
  return {status:res.status.mock.calls[0]?.[0] ?? 200,body:res.json.mock.calls[0][0],
    sql:query.mock.calls.map(([s]) => s).join('\n'),
    audit:query.mock.calls.find(([s]) => s.includes('INSERT INTO audit_events'))?.[1]};
}

describe('admin bonus menus', () => {
  it('previews without updating the fixture', async () => {
    const r = await run(false);
    expect(r.body.choices).toEqual(after);
    expect(r.sql).not.toContain('UPDATE fixtures');
  });
  it.each([{protected:true},{publishedAt:'old'},{choices:[{points:100}]}])('refuses unsafe publication %j', async options => {
    const r = await run(true,options);
    expect(r.status).toBe(409);
    expect(r.sql).not.toContain('UPDATE fixtures');
    expect(r.sql).toContain('ROLLBACK');
  });
  it('rechecks the deadline at the final update', async () => {
    const r = await run(true,{expired:true});
    expect(r.status).toBe(409);
    expect(r.audit).toBeUndefined();
  });
  it('publishes and records the exact preview in one transaction', async () => {
    const r = await run(true);
    expect(r.status).toBe(200);
    expect(r.audit).toEqual(['test',7,{fixtureId:8,gameweek:19,home:'Home',away:'Away',before,after}]);
    expect(r.sql).toMatch(/FOR UPDATE[\s\S]+bonus_menu_protection[\s\S]+UPDATE fixtures[\s\S]+clock_timestamp[\s\S]+INSERT INTO audit_events[\s\S]+COMMIT/);
  });
  it('rolls back a menu if its audit write fails', async () => {
    const r = await run(true,{auditFailure:true});
    expect(r.status).toBe(503);
    expect(r.sql).toContain('ROLLBACK');
  });
});
