import { afterEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/config/database';
import { Prediction } from '../src/models/Prediction';
import { planBonuses, publishDueBonuses, RoundFixture } from '../src/services/bonuses/publication';
import { previousLeagueSeason } from '../src/services/bonuses/history';
import { isHalfBonus } from '../src/services/bonuses/choices';

vi.mock('../src/services/audit', () => ({ recordAudit: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

const fixture = (id: number, changes: Partial<RoundFixture> = {}): RoundFixture => ({
  id, homeTeamId: id, awayTeamId: id + 1, competition: 'PL',
  gameweek: 19, homeScore: null, awayScore: null, settled: false,
  open: true, menu: null, deferred: false, ...changes,
});
const final = fixture(1, { gameweek: 18, homeScore: 1, awayScore: 0, settled: true, open: false });
const next = fixture(2);
const plan = (...rows: RoundFixture[]) => planBonuses(rows, new Map());

describe('shared fixture bonuses', () => {
  it('replays a replacement for one open match without altering the published round', () => {
    const original = plan(final,next).get(next.id)!;
    const target = {...next,menu:{choices:original}};
    const rows = [final,target,fixture(3)];
    const replacement = {id:target.id, seed:'review', attempt:1};
    const preview = planBonuses(rows,new Map(),replacement);
    expect([...preview.keys()]).toEqual([target.id]);
    expect(preview.get(target.id)).not.toEqual(original);
    expect(planBonuses(rows,new Map(),replacement)).toEqual(preview);
    expect(planBonuses(rows,new Map(),{...replacement,attempt:2})).not.toEqual(preview);
    expect(planBonuses([final,{...target,open:false}],new Map(),replacement).size).toBe(0);
    expect(target.menu.choices).toEqual(plan(final,next).get(next.id));
  });

  it('limits halftime choices to linked PL fixtures and uses the provider ID for repeatability', () => {
    const linked = Array.from({ length: 10 }, (_, i) => fixture(i + 10, {
      syncSource: 'football-data', externalId: 6000 + i,
    }));
    const choices = (rows: RoundFixture[]) => [...plan(final, ...rows).values()];
    const menus = choices(linked);
    expect(menus.flat().some(isHalfBonus)).toBe(true);
    expect(menus.every(menu => menu.filter(isHalfBonus).length <= 1)).toBe(true);
    expect(choices(linked.map(r => ({ ...r, id: r.id + 100 })))).toEqual(menus);
    for (const changes of [{ competition: 'CL' }, { externalId: null }, { syncSource: null }]) {
      expect(choices(linked.map(r => ({ ...r, ...changes }))).flat().some(isHalfBonus)).toBe(false);
    }
  });

  it('requires a recorded previous week and every active result settled', () => {
    const pending = fixture(3, { gameweek: 18, open: false, homeScore: 0, awayScore: 0 });
    expect(plan(next).size).toBe(0);
    expect(plan(final, pending, next).size).toBe(0);
    expect(plan(final, { ...pending, deferred: true }, next).size).toBe(1);
    expect(plan(final, { ...pending, settled: true }, next).size).toBe(1);
  });

  it('leaves classic, closed, deferred and later-week fixtures alone', () => {
    const rows = [final, next, fixture(3, { open: false }), fixture(4, { deferred: true }),
      fixture(5, { gameweek: 20 }), fixture(6, { gameweek: 17 })];
    expect([...plan(...rows).keys()]).toEqual([2]);
  });

  it('keeps all published choices after a correction and fills only a late import', () => {
    const choices = plan(final, next).get(next.id)!;
    const published = { ...next, menu: { choices } };
    const corrected = { ...final, homeScore: 3 };
    expect(plan(corrected, published).size).toBe(0);
    const addition = fixture(10, { competition: 'CL' });
    const extra = plan(corrected, published, addition);
    expect([...extra.keys()]).toEqual([10]);
    expect(extra.get(10)?.map(c => c.points)).toEqual([1, 2, 3]);
    expect(extra).toEqual(plan(corrected, published, addition));
    expect(published.menu.choices).toEqual(plan(final, next).get(next.id));
  });

  it('does not leak current-round scores or cup results into a league forecast', () => {
    const ignored = fixture(4, { ...final, id: 4, homeScore: 10 });
    expect(plan(final, next, { ...ignored, gameweek: 19 }, { ...ignored, competition: 'CL' }))
      .toEqual(plan(final, next));
  });

  it('uses provider identities and balanced historical totals', () => {
    const season = previousLeagueSeason(new Map([[57, 999]]));
    expect(season.teams).toHaveLength(20);
    expect(season.teams.find(t => t.teamId === 999)?.scored).toBe(71);
    for (const key of ['scored', 'conceded'] as const) {
      expect(season.teams.reduce((sum, t) => sum + t[key], 0)).toBe(season.homeGoals + season.awayGoals);
    }
  });

  it('keeps the settlement pending if rescoring fails before publication', async () => {
    const sql = vi.spyOn(pool, 'query').mockResolvedValue({
      rows: [{ id: 1, home_score: 1, away_score: 0 }],
    } as never);
    const connect = vi.spyOn(pool, 'connect');
    vi.spyOn(Prediction, 'findAll').mockRejectedValue(new Error('retry later'));
    await expect(publishDueBonuses()).rejects.toThrow('retry later');
    expect(sql).toHaveBeenCalledTimes(1);
    expect(connect).not.toHaveBeenCalled();
  });

  it('rolls back the entire round if one menu cannot be written', async () => {
    vi.spyOn(pool, 'query').mockResolvedValue({ rows: [] } as never);
    let writes = 0;
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('SELECT 1 FROM fixtures')) return { rowCount: 1 };
      if (sql.includes('FROM fixtures ORDER BY')) return { rows: [final, next, fixture(3)] };
      if (sql.includes('FROM teams')) return { rows: [] };
      if (sql.includes('UPDATE fixtures') && ++writes === 2) throw new Error('write failed');
      return { rowCount: 1 };
    });
    const release = vi.fn();
    vi.spyOn(pool, 'connect').mockResolvedValue({ query, release } as never);
    await expect(publishDueBonuses()).rejects.toThrow('write failed');
    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledOnce();
  });

  it('checks UTC kickoffs in the eligibility scan, plan and final publication guard', async () => {
    vi.spyOn(pool, 'query').mockResolvedValue({ rows: [] } as never);
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM fixtures ORDER BY')) return { rows: [final, next] };
      if (sql.includes('FROM teams')) return { rows: [] };
      return { rowCount: 1 };
    });
    vi.spyOn(pool, 'connect').mockResolvedValue({ query, release: vi.fn() } as never);
    expect(await publishDueBonuses()).toBe(1);
    const statements = query.mock.calls.map(([sql]) => sql);
    for (const fragment of ['SELECT 1 FROM fixtures', 'FROM fixtures ORDER BY', 'UPDATE fixtures']) {
      const sql = statements.find(statement => statement.includes(fragment));
      expect(sql).toMatch(/> \((now|clock_timestamp)\(\) AT TIME ZONE 'UTC'\)/);
      expect(sql).not.toMatch(/> (now|clock_timestamp)\(\)/);
    }
  });
});
