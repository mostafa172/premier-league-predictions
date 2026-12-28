import { pool } from '../../config/database';
import { Prediction } from '../../models/Prediction';

// A correction can change bonus winners without changing the final score.
// halftime_pending belongs to result verification and must survive this write.
export async function markSettled(
  fixtureId: number, home: number, away: number,
  halftimeHome: number | null = null, halftimeAway: number | null = null,
) {
  await pool.query(
    `UPDATE fixtures SET scoring_pending = FALSE
     WHERE id = $1 AND scoring_pending AND status = 'finished'
       AND home_score = $2 AND away_score = $3
       AND halftime_home IS NOT DISTINCT FROM $4
       AND halftime_away IS NOT DISTINCT FROM $5`,
    [fixtureId, home, away, halftimeHome, halftimeAway]);
}

export async function retryPendingSettlements() {
  const { rows } = await pool.query<{
    id: number; home_score: number; away_score: number;
    halftime_home: number | null; halftime_away: number | null;
  }>(
    `SELECT id, home_score, away_score, halftime_home, halftime_away FROM fixtures
     WHERE scoring_pending AND status = 'finished'
       AND home_score IS NOT NULL AND away_score IS NOT NULL`);
  for (const row of rows) {
    const predictions = await Prediction.findAll({ where: { fixtureId: row.id } });
    for (const prediction of predictions) await prediction.calculateAndUpdatePoints();
    await markSettled(row.id, row.home_score, row.away_score, row.halftime_home, row.halftime_away);
  }
}
