import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/sequelize';

interface Award {
  trophy: 'sharpshooter' | 'oracle' | 'perfect_ten' | 'bonus_expert';
  points: number;
}

interface WeeklyProgress {
  userId: number;
  awards: Award[];
  exactScores: number;
  correctOutcomes: number;
  bonusHits: number;
  baseBonusPoints: number;
  bonusPending: boolean;
  settled: boolean;
}

// Read both players together so the comparison uses the same settlement state.
export async function weekAchievements(gameweek: number, userIds: number[]) {
  const rows = await sequelize.query<WeeklyProgress>(`
    SELECT p.user_id AS "userId", p.exact_scores AS "exactScores",
           p.correct_outcomes AS "correctOutcomes", p.bonus_hits AS "bonusHits",
           p.base_bonus_points AS "baseBonusPoints", p.bonus_pending AS "bonusPending",
           s.gameweek IS NOT NULL AS settled, COALESCE(a.awards, '[]'::jsonb) AS awards
    FROM weekly_progress p
    LEFT JOIN settled_gameweeks s USING (gameweek)
    LEFT JOIN (
      SELECT user_id, gameweek,
        jsonb_agg(jsonb_build_object('trophy', trophy, 'points', points) ORDER BY trophy) AS awards
      FROM weekly_awards WHERE gameweek = :gameweek AND user_id IN (:userIds)
      GROUP BY user_id, gameweek
    ) a USING (user_id, gameweek)
    WHERE p.gameweek = :gameweek AND p.user_id IN (:userIds)
  `, { type: QueryTypes.SELECT, replacements: { gameweek, userIds } });
  return new Map(rows.map(({userId, awards, ...progress}) => [userId, {awards, progress}]));
}

export function awardPoints(awards: Award[]) {
  return awards.reduce((sum, award) => sum + award.points, 0);
}

// Rank the entire field in SQL, then restrict the response to the signed-in player.
export function playerHistory(userId: number) {
  return sequelize.query(`
    SELECT r.gameweek, r.weekly_rank AS "weeklyRank", r.overall_rank AS "overallRank",
           r.weekly_points AS "weeklyPoints", r.overall_points AS "overallPoints",
           r.captured_at AS "capturedAt",
           CASE WHEN r.captured_at IS NULL THEN 'reconstructed' ELSE 'recorded' END AS source,
           r.original_weekly_rank AS "originalWeeklyRank", r.original_overall_rank AS "originalOverallRank",
           r.original_weekly_points AS "originalWeeklyPoints", r.original_overall_points AS "originalOverallPoints",
           COALESCE(w.achievement_points, 0) AS "achievementPoints", COALESCE(a.awards, '[]'::jsonb) AS awards
    FROM rank_history r
    LEFT JOIN weekly_scores w USING (user_id, gameweek)
    LEFT JOIN (
      SELECT user_id, gameweek,
        jsonb_agg(jsonb_build_object('trophy', trophy, 'points', points) ORDER BY trophy) AS awards
      FROM weekly_awards WHERE user_id = :userId GROUP BY user_id, gameweek
    ) a USING (user_id, gameweek)
    WHERE r.user_id = :userId ORDER BY r.gameweek
  `, { type: QueryTypes.SELECT, replacements: {userId} });
}
