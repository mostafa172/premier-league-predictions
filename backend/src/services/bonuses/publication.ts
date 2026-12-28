import type { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { recordAudit } from '../audit';
import { BonusChoice, chooseBonuses, recordBonuses } from './choices';
import { buildForecast, buildHalfForecast } from './forecast';
import { previousLeagueSeason } from './history';
import { retryPendingSettlements } from './settlement';

export interface RoundFixture {
  id: number;
  gameweek: number;
  competition: string;
  externalId?: number | null;
  syncSource?: string | null;
  halftimeHome?: number | null;
  halftimeAway?: number | null;
  homeTeamId: number;
  awayTeamId: number;
  homeScore: number | null;
  awayScore: number | null;
  settled: boolean;
  deferred: boolean;
  open: boolean;
  menu: { choices: BonusChoice[] } | null;
}

const model = 'league-v3';

// Rows arrive in kickoff and fixture ID order. A late import can use the
// remaining variety budget without replacing a single previously offered pick.
export function planBonuses(rows: RoundFixture[], localIds: Map<number, number>, replacement?: {id: number; seed: string; attempt: number}) {
  const plan = new Map<number, BonusChoice[]>();
  const weeks = new Set(rows.filter(r => r.gameweek >= 19 && r.open && !r.deferred && (replacement ? r.id === replacement.id : !r.menu))
    .map(r => r.gameweek));
  for (const week of weeks) {
    const previous = rows.filter(r => r.gameweek === week - 1);
    if (!replacement && (!previous.length || previous.some(r => !r.deferred && !r.settled))) continue;

    const round = rows.filter(r => r.gameweek === week);
    const seen = new Map<string, number>();
    for (const row of round) if (row.menu && row.id !== replacement?.id) recordBonuses(row.menu.choices, seen);
    const forecasts = new Map<string, ReturnType<typeof buildForecast>>();
    let halves: ReturnType<typeof buildHalfForecast> | undefined;
    for (const row of round) {
      if (!row.open || row.deferred || (replacement ? row.id !== replacement.id : row.menu)) continue;
      let forecast = forecasts.get(row.competition);
      if (!forecast) {
        const league = rows.filter(r => r.competition === row.competition);
        const played = league.flatMap(r => r.gameweek < week && r.settled &&
          r.homeScore != null && r.awayScore != null
          ? [{ ...r, homeScore: r.homeScore, awayScore: r.awayScore }] : []);
        const prior = row.competition === 'PL' ? previousLeagueSeason(localIds) : null;
        if (row.competition === 'PL') halves = buildHalfForecast(played, prior);
        forecast = buildForecast(played, prior,
          league.flatMap(r => [r.homeTeamId, r.awayTeamId]));
        forecasts.set(row.competition, forecast);
      }
      const [home, away] = forecast(row.homeTeamId, row.awayTeamId);
      // Keep the playground's stable seed independent of local insertion order.
      const linked = row.syncSource === 'football-data' && row.externalId != null;
      const seed = replacement?.seed ?? ['league-v1', week, linked ? row.externalId : row.id].join('/');
      const shares = linked && row.competition === 'PL' ? halves?.(row.homeTeamId, row.awayTeamId) : undefined;
      // Rebuild the same sequence on confirmation. Each generated set adds
      // variety penalties, so trying again also works for a strong favourite.
      if (replacement && row.menu) {
        recordBonuses(row.menu.choices, seen);
        for (let i = 1; i < replacement.attempt; i++) {
          chooseBonuses(home, away, seed + '/' + i, seen, shares);
        }
      }
      plan.set(row.id, chooseBonuses(home, away, replacement ? seed + '/' + replacement.attempt : seed, seen, shares));
    }
  }
  return plan;
}

export async function forecastInputs(client: PoolClient) {
  const { rows } = await client.query<RoundFixture>(`
    SELECT id, gameweek, COALESCE(competition_code, 'PL') AS competition,
      sync_source AS "syncSource", external_id AS "externalId",
      halftime_home AS "halftimeHome", halftime_away AS "halftimeAway",
      home_team_id AS "homeTeamId", away_team_id AS "awayTeamId",
      home_score AS "homeScore", away_score AS "awayScore",
      status = 'finished' AND home_score IS NOT NULL AND away_score IS NOT NULL
        AND NOT scoring_pending AS settled,
      status = 'upcoming' AND LEAST(deadline, match_date) > (now() AT TIME ZONE 'UTC') AS open,
      bonus_deferred AS deferred, bonus_menu AS menu
    FROM fixtures ORDER BY match_date, external_id, id`);
  const teams = await client.query<{id: number; external_id: number}>(`
    SELECT id, external_id FROM teams WHERE external_source = 'football-data' AND external_id IS NOT NULL`);
  return { rows, ids: new Map(teams.rows.map(t => [t.external_id, t.id])) };
}

export async function publishDueBonuses(): Promise<number> {
  await retryPendingSettlements();
  await pool.query('SELECT release_expired_twins()');
  const client = await pool.connect();
  let created = 0;
  try {
    await client.query('BEGIN');
    // Different sync jobs can finish together. Serialize only the publication step.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('fixture-bonus-publication'))");
    // Fixture times are UTC timestamps without a time zone. Compare like types
    // so the server's session time zone cannot shift a publication deadline.
    // Most ticks have nothing to publish. Avoid reading the entire season on those ticks.
    const due = await client.query(`
      SELECT 1 FROM fixtures f WHERE f.gameweek >= 19 AND f.bonus_menu IS NULL
        AND NOT f.bonus_deferred AND f.status = 'upcoming'
        AND LEAST(f.deadline, f.match_date) > (now() AT TIME ZONE 'UTC')
        AND f.gameweek - 1 IN (
          SELECT gameweek FROM fixtures GROUP BY gameweek
          HAVING bool_and(bonus_deferred OR (status = 'finished' AND NOT scoring_pending
            AND home_score IS NOT NULL AND away_score IS NOT NULL))
        ) LIMIT 1`);
    if (due.rowCount) {
      const { rows, ids } = await forecastInputs(client);
      const plan = planBonuses(rows, ids);
      for (const row of rows) {
        const choices = plan.get(row.id);
        if (!choices) continue;
        const result = await client.query(`
          UPDATE fixtures SET bonus_menu = jsonb_build_object(
            'model', $2::text, 'publishedAt', CURRENT_TIMESTAMP, 'choices', $3::jsonb)
          WHERE id = $1 AND bonus_menu IS NULL AND NOT bonus_deferred
            AND status = 'upcoming' AND LEAST(deadline, match_date) > (clock_timestamp() AT TIME ZONE 'UTC')
            AND gameweek = $4 AND home_team_id = $5 AND away_team_id = $6`,
          [row.id, model, JSON.stringify(choices), row.gameweek, row.homeTeamId, row.awayTeamId]);
        created += result.rowCount ?? 0;
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  if (created) await recordAudit({ source: 'sync', action: 'bonuses.publish', outcome: 'success',
    details: { created } });
  return created;
}
