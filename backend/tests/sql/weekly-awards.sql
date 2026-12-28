-- Run via psql -X -v ON_ERROR_STOP=1 against an empty, migrated disposable database.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT FROM users) OR EXISTS (SELECT FROM fixtures) OR EXISTS (SELECT FROM rank_snapshots) THEN
    RAISE EXCEPTION 'This test needs an empty disposable database';
  END IF;
END $$;

INSERT INTO users (id, username, email, password)
SELECT i, 'Player'||i, i||'@example.invalid', 'unused' FROM generate_series(1,13) i;
INSERT INTO teams (id, name, abbreviation)
SELECT i, 'Club '||i, 'C'||i FROM generate_series(1,22) i;
INSERT INTO fixtures (id, home_team_id, away_team_id, match_date, deadline, gameweek, bonus_menu)
SELECT i, 2*i-1, 2*i, now()+interval '2 days', now()+interval '2 days', 19,
  '{"choices":[{"kind":"total_at_least","threshold":2,"points":1},{"kind":"both_score","points":2},{"kind":"half_goalless","half":"first","points":3}]}'
FROM generate_series(1,11) i;

-- Seven +1s and one +2. A boosted +1 on its own cannot replace the +2.
INSERT INTO predictions (user_id, fixture_id, predicted_home_score, predicted_away_score,
                         bonus_pick, second_bonus_pick, special, backup_home, backup_away)
SELECT u.id,f.id, CASE WHEN u.id=2 AND f.id=1 THEN 0 ELSE 2 END,1,
       CASE WHEN f.id<=7 THEN 1 END,
       CASE WHEN f.id=1 AND u.id<>3 THEN 2 WHEN f.id=2 AND u.id=4 THEN 3 END,
       CASE WHEN f.id=1 AND u.id=2 THEN 'second_chance'
            WHEN f.id=1 AND u.id=3 THEN 'bonus_boost' END,
       CASE WHEN u.id=2 AND f.id=1 THEN 2 END, CASE WHEN u.id=2 AND f.id=1 THEN 1 END
FROM users u CROSS JOIN fixtures f WHERE f.id<=10;

UPDATE fixtures SET status='finished', home_score=2, away_score=1 WHERE id<=10;
UPDATE predictions SET points=10, bonus_points=coalesce(bonus_pick,0)
  + CASE WHEN second_bonus_pick=2 THEN 2 WHEN special='bonus_boost' THEN 1 ELSE 0 END;
UPDATE predictions SET points=7+bonus_points;
UPDATE fixtures SET scoring_pending=false WHERE id<=10;
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN
  IF EXISTS (SELECT FROM weekly_awards) OR EXISTS (SELECT FROM rank_snapshots) THEN
    RAISE EXCEPTION 'An open week cannot earn trophies or a snapshot';
  END IF;
END $$;

UPDATE fixtures SET bonus_deferred=true WHERE id=11;
DO $$ BEGIN
  IF (SELECT total_points FROM weekly_scores WHERE user_id=1) IS DISTINCT FROM 91
     OR (SELECT exact_scores FROM weekly_progress WHERE user_id=2) IS DISTINCT FROM 10
     OR (SELECT achievement_points FROM weekly_scores WHERE user_id=3) IS DISTINCT FROM 10
     OR (SELECT achievement_points FROM weekly_scores WHERE user_id=4) IS DISTINCT FROM 10
     OR (SELECT max(weekly_rank) FROM rank_history) IS DISTINCT FROM 13 THEN
    RAISE EXCEPTION 'Stacking, Second Chance, pending split, Boost or full-field ranking failed';
  END IF;
END $$;

UPDATE fixtures SET halftime_home=1, halftime_away=0 WHERE id=2;
UPDATE fixtures SET scoring_pending=false WHERE id=2;
DO $$ BEGIN
  IF (SELECT achievement_points FROM weekly_scores WHERE user_id=4) IS DISTINCT FROM 12 THEN
    RAISE EXCEPTION 'Verified halftime must release Bonus Expert';
  END IF;
END $$;
UPDATE fixtures SET home_score=0 WHERE id=1;
UPDATE predictions SET points=CASE WHEN user_id=2 THEN 7 ELSE 1 END, bonus_points=0 WHERE fixture_id=1;
UPDATE fixtures SET scoring_pending=false WHERE id=1;
SELECT capture_settled_ranks();
DO $$ BEGIN
  IF (SELECT achievement_points FROM weekly_scores WHERE user_id=4) IS DISTINCT FROM 5
     OR NOT EXISTS (SELECT FROM rank_history WHERE user_id=1 AND original_weekly_points=91
       AND weekly_points=75 AND original_weekly_rank=1 AND weekly_rank>1 AND captured_at IS NOT NULL) THEN
    RAISE EXCEPTION 'A correction must revise scores while retaining the original table';
  END IF;
END $$;
ROLLBACK;
