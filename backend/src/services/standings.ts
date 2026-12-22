import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/sequelize';

interface Player {
  id: number;
  username: string;
  joinedAt?: Date;
  isCreator?: boolean;
  scores: Record<number, number>;
}

// Players arrive in username order. Stable sorting preserves that tiebreaker.
export function rankStandings(players: Player[], weeks: number[], viewerId?: number) {
  const global = viewerId !== undefined;
  const latest = weeks[0];
  const totals = players.map(player => ({
    player,
    points: Object.values(player.scores).reduce((sum, score) => sum + score, 0)
  }));
  function rank(week?: number, previous = false) {
    return totals.map(({ player, points }) => ({
      player,
      points: previous ? points - (player.scores[latest] ?? 0)
        : week === undefined ? points : player.scores[week] ?? 0
    })).filter(row => row.points > 0)
      .sort((a, b) => b.points - a.points);
  }

  // Reconstruct the previous table before trimming to the visible top ten.
  const prior = new Map<number, number>();
  if (weeks.length > 1) {
    rank(undefined, true).forEach(({ player }, i) => prior.set(player.id, i + 1));
  }
  function rows(week?: number) {
    return rank(week).flatMap(({ player, points }, i) => {
      if (global && i >= 10 && player.id !== viewerId) return [];
      const old = prior.get(player.id);
      return [{
        userId: player.id,
        username: player.username,
        totalPoints: points,
        rank: i + 1,
        ...(global ? {} : { id: player.id, isCreator: player.isCreator, joinedAt: player.joinedAt }),
        ...(week === undefined ? { movement: old === undefined ? null : old - (i + 1) } : {})
      }];
    });
  }
  return {
    memberCount: players.length,
    overall: rows(),
    gameweeks: weeks.map(gameweek => ({ gameweek, rows: rows(gameweek) }))
  };
}

export async function getStandings(scope: { viewerId: number } | { leagueId: number }) {
  const league = 'leagueId' in scope;
  const weeks = await sequelize.query<{ gameweek: number }>(
    "SELECT DISTINCT gameweek FROM fixtures WHERE status = 'finished' ORDER BY gameweek DESC",
    { type: QueryTypes.SELECT }
  );
  // Only expose awarded points. A future pick must not affect either table.
  const players = await sequelize.query<Player>(`
    SELECT u.id, u.username,
      ${league ? 'lm.joined_at AS "joinedAt", l.created_by = u.id AS "isCreator",' : ''}
      COALESCE(jsonb_object_agg(s.gameweek, s.points)
        FILTER (WHERE s.gameweek IS NOT NULL), '{}'::jsonb) AS scores
    FROM users u
    ${league ? `JOIN league_memberships lm ON lm.user_id = u.id AND lm.league_id = :leagueId
               JOIN leagues l ON l.id = lm.league_id` : ''}
    LEFT JOIN (
      SELECT p.user_id, f.gameweek, SUM(p.points) AS points
      FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
      WHERE f.status = 'finished'
      GROUP BY p.user_id, f.gameweek
    ) s ON s.user_id = u.id
    GROUP BY u.id, u.username ${league ? ', lm.joined_at, l.created_by' : ''}
    ORDER BY u.username, u.id
  `, { type: QueryTypes.SELECT, replacements: league ? { leagueId: scope.leagueId } : {} });
  return rankStandings(players, weeks.map(row => row.gameweek), league ? undefined : scope.viewerId);
}
