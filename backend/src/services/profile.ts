import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/sequelize';
import { playerHistory } from './achievements';
import { getStandings } from './standings';
import { matchPoints, versionForGameweek } from './scoring';
import type { Special } from '../models/Prediction';
import { isHalfBonus, type BonusChoice } from './bonuses/choices';

interface PickRow {
  gameweek: number;
  home: number;
  away: number;
  backupHome: number | null;
  backupAway: number | null;
  finalHome: number | null;
  finalAway: number | null;
  special: Special | null;
  doubled: boolean;
  points: number;
  bonusPoints: number;
  bonusHits: number;
  baseBonusPoints: number;
  choices: BonusChoice[];
  missingHalf: boolean;
}

export function performance(row: PickRow) {
  const { finalHome: h, finalAway: a, special, doubled, gameweek } = row;
  if (h == null || a == null) return null;
  const base = (x: number, y: number) => matchPoints(versionForGameweek(gameweek), x, y, h, a, false);
  const primary = base(row.home, row.away);
  const backupWins = special === 'second_chance' && row.backupHome != null && row.backupAway != null
    && base(row.backupHome, row.backupAway) > primary;
  const home = backupWins ? row.backupHome! : row.home;
  const away = backupWins ? row.backupAway! : row.away;
  // Compare with the original pick, retaining the ordinary double when applicable.
  const baseline = primary * (doubled ? 2 : 1);
  return {
    exact: home === h && away === a,
    margin: home - away === h - a,
    outcome: Math.sign(home - away) === Math.sign(h - a),
    backupWins,
    specialGain: special ? row.points - row.baseBonusPoints - baseline : 0,
    pending: row.missingHalf ? row.choices.filter(isHalfBonus).length : 0,
  };
}

export async function getProfile(userId: number) {
  const [rows, history, standings] = await Promise.all([
    sequelize.query<PickRow>(`
      SELECT f.id, f.gameweek, f.match_date AS "matchDate",
        jsonb_build_object('id',h.id,'name',h.name,'logoUrl',h.logo_url) AS "homeTeam",
        jsonb_build_object('id',a.id,'name',a.name,'logoUrl',a.logo_url) AS "awayTeam",
        p.predicted_home_score AS home, p.predicted_away_score AS away,
        p.backup_home AS "backupHome", p.backup_away AS "backupAway",
        p.is_double AS doubled, p.special, p.points, p.bonus_points AS "bonusPoints",
        p.bonus_hits AS "bonusHits", p.base_bonus_points AS "baseBonusPoints",
        f.halftime_home IS NULL AS "missingHalf",
        f.status = 'upcoming' AND f.match_date > now() AT TIME ZONE 'UTC' AS upcoming,
        CASE WHEN f.status='finished' AND NOT f.scoring_pending THEN f.home_score END AS "finalHome",
        CASE WHEN f.status='finished' AND NOT f.scoring_pending THEN f.away_score END AS "finalAway",
        COALESCE((SELECT jsonb_agg(c - 'probability' ORDER BY c->'points')
          FROM jsonb_array_elements(f.bonus_menu->'choices') c
          WHERE c->'points' IN (to_jsonb(p.bonus_pick), to_jsonb(p.second_bonus_pick))), '[]') AS choices
      FROM predictions p JOIN fixtures f ON f.id=p.fixture_id
      JOIN teams h ON h.id=f.home_team_id JOIN teams a ON a.id=f.away_team_id
      WHERE p.user_id=:userId AND NOT f.bonus_deferred
      ORDER BY f.gameweek, f.match_date, f.id
    `, { type: QueryTypes.SELECT, replacements: {userId} }),
    playerHistory(userId), getStandings({viewerId: userId})
  ]);
  const me = standings.overall.find(x => x.userId === userId);
  const picks = rows.map(row => ({...row, result: performance(row)}));
  // Twin Double adds a second multiplier. Attribute only the incremental slot.
  const first = picks.find(p => p.special === 'twin_double' && p.result);
  for (const p of picks) {
    if (p.special === 'twin_double' && p !== first && p.result) {
      p.result.specialGain = (p.points - p.bonusPoints) / 2;
    }
  }
  return {rank: me?.rank ?? null, movement: me?.movement ?? null, history, picks};
}
