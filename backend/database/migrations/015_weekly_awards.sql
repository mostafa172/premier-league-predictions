-- Deferred fixtures have released their picks. A week needs at least one
-- played fixture, and a pending score write must finish before it can close.
CREATE VIEW settled_gameweeks AS
SELECT gameweek
FROM fixtures
WHERE NOT bonus_deferred
GROUP BY gameweek
HAVING bool_and(status = 'finished' AND home_score IS NOT NULL
                AND away_score IS NOT NULL AND NOT scoring_pending);

-- Mirror matchPoints('gw19', ..., false) solely to choose the Second Chance
-- scoreline. Both predictions share the same multiplier and bonus choices.
CREATE FUNCTION gw19_base_points(h integer, a integer, actual_h integer, actual_a integer)
RETURNS integer LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT (sign(h - a) = sign(actual_h - actual_a))::integer
       + 2 * (h - a = actual_h - actual_a)::integer
       + (h = actual_h)::integer + (a = actual_a)::integer
       + 2 * (h = actual_h AND a = actual_a)::integer
$$;

-- Exactly one result per player and fixture. Keep the primary pick on ties.
-- Only a selected half-based option can leave this player's bonus pending.
CREATE VIEW weekly_progress AS
WITH played AS (
  SELECT p.user_id, f.gameweek, f.home_score, f.away_score,
         p.predicted_home_score, p.predicted_away_score, p.backup_home, p.backup_away,
         f.gameweek >= 19 AND p.special = 'second_chance' AND
           gw19_base_points(p.backup_home, p.backup_away, f.home_score, f.away_score) >
           gw19_base_points(p.predicted_home_score, p.predicted_away_score, f.home_score, f.away_score)
           AS use_backup,
         p.bonus_hits, p.base_bonus_points,
         f.gameweek >= 19 AND f.halftime_home IS NULL AND p.bonus_pick IS NOT NULL
           AND EXISTS (
             SELECT FROM jsonb_array_elements(f.bonus_menu->'choices') choice
             WHERE choice->'points' IN (to_jsonb(p.bonus_pick), to_jsonb(p.second_bonus_pick))
               AND choice->>'kind' IN ('half_at_least', 'half_at_most', 'half_goalless',
                 'more_goals_in_half', 'both_halves_score', 'team_scores_both_halves',
                 'halftime_draw', 'halftime_lead')
           ) AS bonus_pending
  FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
  WHERE f.status = 'finished' AND NOT f.bonus_deferred AND NOT f.scoring_pending
    AND f.home_score IS NOT NULL AND f.away_score IS NOT NULL
), effective AS (
  SELECT user_id, gameweek, home_score, away_score, bonus_hits, base_bonus_points, bonus_pending,
         CASE WHEN use_backup THEN backup_home ELSE predicted_home_score END AS pick_home,
         CASE WHEN use_backup THEN backup_away ELSE predicted_away_score END AS pick_away
  FROM played
)
SELECT user_id, gameweek,
       count(*) FILTER (WHERE pick_home = home_score AND pick_away = away_score)::integer AS exact_scores,
       count(*) FILTER (WHERE sign(pick_home - pick_away) = sign(home_score - away_score))::integer AS correct_outcomes,
       sum(bonus_hits)::integer AS bonus_hits,
       sum(base_bonus_points)::integer AS base_bonus_points,
       bool_or(bonus_pending) AS bonus_pending
FROM effective
GROUP BY user_id, gameweek;

-- One row per earned trophy. A correction can grant or revoke a trophy
-- without appending another reward or changing the stored fixture points.
CREATE VIEW weekly_awards AS
SELECT p.user_id, p.gameweek, award.trophy,
       CASE WHEN p.gameweek >= 19 THEN award.reward ELSE 0 END AS points
FROM weekly_progress p JOIN settled_gameweeks USING (gameweek)
CROSS JOIN LATERAL (VALUES
  ('sharpshooter', 3, p.exact_scores >= 4),
  ('oracle',       2, p.correct_outcomes >= 8),
  ('perfect_ten',  5, p.correct_outcomes >= 10),
  ('bonus_expert', 2, p.gameweek >= 19 AND NOT p.bonus_pending
                       AND p.bonus_hits >= 7 AND p.base_bonus_points >= 9)
) AS award(trophy, reward, earned)
WHERE award.earned;

-- Aggregate separately before joining. Each prediction already includes
-- its fixture bonuses. In-progress weeks still show their finished matches.
CREATE VIEW weekly_scores AS
WITH matches AS (
  SELECT p.user_id, f.gameweek, sum(p.points)::integer AS match_points
  FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
  WHERE f.status = 'finished' AND NOT f.bonus_deferred
  GROUP BY p.user_id, f.gameweek
), awards AS (
  SELECT user_id, gameweek, sum(points)::integer AS achievement_points
  FROM weekly_awards
  GROUP BY user_id, gameweek
)
SELECT user_id, gameweek, match_points,
       coalesce(achievement_points, 0) AS achievement_points,
       match_points + coalesce(achievement_points, 0) AS total_points
FROM matches LEFT JOIN awards USING (user_id, gameweek);
