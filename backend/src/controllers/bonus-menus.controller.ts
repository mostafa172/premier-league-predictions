import { isDeepStrictEqual } from 'node:util';
import type { RequestHandler } from 'express';
import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { forecastInputs, planBonuses } from '../services/bonuses/publication';
import type { BonusChoice } from '../services/bonuses/choices';

const eligible = `f.gameweek BETWEEN 19 AND 38 AND f.status='upcoming' AND NOT f.bonus_deferred
  AND f.bonus_menu IS NOT NULL AND LEAST(f.deadline,f.match_date) > (clock_timestamp() AT TIME ZONE 'UTC')
  AND NOT EXISTS (SELECT 1 FROM bonus_menu_protection p WHERE p.fixture_id=f.id)`;

export const bonusMenus: RequestHandler = async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { rows } = await pool.query(`
      SELECT f.id, f.gameweek, f.match_date AT TIME ZONE 'UTC' AS "matchDate",
        json_build_object('name',h.name,'logoUrl',h.logo_url) AS "homeTeam",
        json_build_object('name',a.name,'logoUrl',a.logo_url) AS "awayTeam",
        f.bonus_menu AS menu,
        CASE WHEN ${eligible} THEN ''
          WHEN f.bonus_deferred THEN 'Deferred'
          WHEN f.status <> 'upcoming' OR LEAST(f.deadline,f.match_date) <= (clock_timestamp() AT TIME ZONE 'UTC') THEN 'Closed'
          WHEN f.bonus_menu IS NULL THEN 'Pending'
          ELSE 'Pick saved' END AS reason
      FROM fixtures f JOIN teams h ON h.id=f.home_team_id JOIN teams a ON a.id=f.away_team_id
      WHERE f.gameweek BETWEEN 19 AND 38 ORDER BY f.gameweek,f.match_date,f.id`);
    const log = await pool.query(`
      SELECT occurred_at AS "at", actor_id AS "actor", details
      FROM audit_events WHERE action='bonuses.regenerated' ORDER BY id DESC LIMIT 100`);
    res.json({ rows, history: log.rows });
  } catch {
    res.status(503).json({message:'Could not load bonus menus.'});
  }
};

class Conflict extends Error {}

function sameMenu(a: BonusChoice[], b: BonusChoice[]) {
  const conditions = (choices: BonusChoice[]) => choices.map(({ probability, ...choice }) => choice)
    .sort((x,y) => x.points-y.points);
  return isDeepStrictEqual(conditions(a), conditions(b));
}

async function regenerate(client: PoolClient, id: number, body: any, publish: boolean,
  actor: number, requestId: string) {
  if (publish) {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('fixture-bonus-publication'))");
    // Both prediction write paths hold FOR SHARE. Read protection in a fresh
    // statement after waiting for any player transaction to finish.
    await client.query('SELECT id FROM fixtures WHERE id=$1 FOR UPDATE', [id]);
  }
  const {rows:[f]} = await client.query(`
    SELECT f.gameweek, f.bonus_menu AS menu, h.name AS home, a.name AS away
    FROM fixtures f JOIN teams h ON h.id=f.home_team_id JOIN teams a ON a.id=f.away_team_id
    WHERE f.id=$1 AND ${eligible}`, [id]);
  if (!f || f.menu.publishedAt !== body.publishedAt || f.gameweek !== body.gameweek)
    throw new Conflict('This fixture changed or is protected. Review the refreshed menu.');

  const { rows, ids } = await forecastInputs(client);
  const choices = planBonuses(rows, ids, {id, seed: ['admin', id, body.publishedAt].join('/'), attempt: body.attempt}).get(id);
  if (!choices || sameMenu(choices, f.menu.choices))
    throw new Conflict('No new choices for this attempt. Try another preview.');
  if (!publish) return {choices};
  if (!isDeepStrictEqual(choices, body.choices))
    throw new Conflict('The forecast changed. Generate a fresh preview.');
  const result = await client.query(`
    UPDATE fixtures f SET bonus_menu = jsonb_build_object('publishedAt',clock_timestamp(),
      'model','league-v3','choices',$2::jsonb,'revision',COALESCE((bonus_menu->>'revision')::int,0)+1)
    WHERE f.id=$1 AND ${eligible} RETURNING bonus_menu`, [id, JSON.stringify(choices)]);
  if (!result.rowCount) throw new Conflict('Predictions closed during review.');
  await client.query(`
    INSERT INTO audit_events (request_id,source,action,outcome,actor_id,details)
    VALUES ($1,'api','bonuses.regenerated','success',$2,$3)`,
    [requestId,actor,{fixtureId:id,gameweek:f.gameweek,home:f.home,away:f.away,
      before:f.menu.choices,after:choices}]);
  return {menu:result.rows[0].bonus_menu};
}

export const changeBonusMenu = (publish: boolean): RequestHandler => async (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const id = Number(req.params.fixtureId);
  const body = req.body;
  if (!Number.isInteger(id) || id < 1 || id > 2147483647 || !Number.isSafeInteger(body?.attempt)
      || body.attempt < 1 || body.attempt > 8 || typeof body.publishedAt !== 'string' || !Number.isInteger(body.gameweek)
      || (publish && !Array.isArray(body.choices))) {
    return res.status(400).json({message:'Invalid menu request.'});
  }
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query(publish ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result = await regenerate(client,id,body,publish,req.user!.id,res.locals.requestId);
    await client.query('COMMIT');
    return res.json(result);
  } catch (err) {
    await client?.query('ROLLBACK').catch(() => {});
    if (err instanceof Conflict) return res.status(409).json({message:err.message});
    return res.status(503).json({message:'Unable to update bonuses. Refresh and try again.'});
  } finally {
    client?.release();
  }
};
