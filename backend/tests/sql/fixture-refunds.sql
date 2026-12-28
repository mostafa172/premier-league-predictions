-- Run with psql -X -v ON_ERROR_STOP=1 on an empty migrated disposable database.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT FROM users) OR EXISTS (SELECT FROM fixtures) THEN
    RAISE EXCEPTION 'This test needs an empty disposable database';
  END IF;
END $$;

INSERT INTO users (id,username,email,password)
SELECT i,'Player'||i,i||'@example.invalid','unused' FROM generate_series(1,3) i;
INSERT INTO teams (id,name,abbreviation)
SELECT i,'Club '||i,'C'||i FROM generate_series(1,26) i;
INSERT INTO fixtures (id,home_team_id,away_team_id,match_date,deadline,gameweek,bonus_menu)
SELECT i,2*i-1,2*i,now()+interval '2 days',now()+interval '2 days',
       CASE WHEN i<=8 THEN 19 ELSE 20 END,
       '{"choices":[{"points":1},{"points":2},{"points":3}]}'
FROM generate_series(1,13) i;

-- Both weeks have ten picks. The destination double is already locked.
INSERT INTO predictions (user_id,fixture_id,predicted_home_score,predicted_away_score,
                         is_double,bonus_pick,second_bonus_pick)
SELECT 1,i,2,1,i IN (1,9),1,3 FROM generate_series(1,13) i WHERE i<=5 OR i>=9;
UPDATE fixtures SET status='live' WHERE id=9;
SET CONSTRAINTS ALL IMMEDIATE;

-- An ordinary kickoff change preserves all picks.
UPDATE fixtures SET match_date=match_date+interval '1 day' WHERE id=1;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM predictions WHERE fixture_id=1 AND is_double AND second_bonus_pick=3)
    THEN RAISE EXCEPTION 'Lost picks on a time change'; END IF;
END $$;
UPDATE fixtures SET bonus_deferred=true WHERE id=1;
DO $$ BEGIN
  IF EXISTS (SELECT FROM predictions WHERE fixture_id=1 AND
    (is_double OR bonus_pick IS NOT NULL OR second_bonus_pick IS NOT NULL))
    THEN RAISE EXCEPTION 'Postponement did not refund immediately'; END IF;
END $$;
INSERT INTO predictions (user_id,fixture_id,predicted_home_score,predicted_away_score,
                         is_double,bonus_pick,second_bonus_pick) VALUES (1,6,1,1,true,2,3);
UPDATE fixtures SET gameweek=20,bonus_deferred=false WHERE id=1;

-- Direct move, no intermediate postponement. Include a locked deadline,
-- a second score, a shared double and a Bonus Boost on different players.
INSERT INTO predictions (user_id,fixture_id,predicted_home_score,predicted_away_score,
                         is_double,bonus_pick,special,backup_home,backup_away)
VALUES (2,2,2,1,true,1,'second_chance',0,0),(3,2,2,1,true,2,'bonus_boost',NULL,NULL);
UPDATE fixtures SET gameweek=20,deadline=now()-interval '1 minute' WHERE id=2;
INSERT INTO predictions (user_id,fixture_id,predicted_home_score,predicted_away_score,
                         bonus_pick,second_bonus_pick) VALUES (1,7,0,0,1,2);
DO $$ BEGIN
  IF (SELECT count(*) FROM predictions WHERE fixture_id IN (1,2)
        AND predicted_home_score=2 AND predicted_away_score=1 AND NOT is_double
        AND bonus_pick IS NULL AND second_bonus_pick IS NULL AND special IS NULL
        AND backup_home IS NULL AND backup_away IS NULL) <> 4
    THEN RAISE EXCEPTION 'Moved picks must retain only the score'; END IF;
  IF (SELECT count(*) FROM predictions WHERE user_id=1 AND is_double)<>2
     OR (SELECT count(*) FROM predictions WHERE user_id=1 AND is_double AND fixture_id IN (6,9))<>2
    THEN RAISE EXCEPTION 'Incorrect weekly doubles'; END IF;
END $$;

-- Keep a reserved Twin Double while another same-week fixture is open.
INSERT INTO predictions (user_id,fixture_id,predicted_home_score,predicted_away_score,is_double,special)
VALUES (2,3,1,0,true,'twin_double'),(2,4,1,0,true,'twin_double');
UPDATE fixtures SET status='live' WHERE id=3;
UPDATE fixtures SET bonus_deferred=true WHERE id=4;
DO $$ BEGIN
  IF (SELECT count(*) FROM predictions WHERE special='twin_double')<>2
    THEN RAISE EXCEPTION 'Released a movable twin too soon'; END IF;
END $$;
UPDATE fixtures SET gameweek=20,bonus_deferred=false WHERE id=4;
DO $$ BEGIN
  IF EXISTS (SELECT FROM predictions WHERE special='twin_double')
    OR NOT EXISTS (SELECT FROM predictions WHERE user_id=2 AND fixture_id=3 AND is_double)
    OR EXISTS (SELECT FROM predictions WHERE user_id=2 AND fixture_id=4 AND is_double)
    THEN RAISE EXCEPTION 'Twin refund did not preserve the locked leg as regular 2x'; END IF;
END $$;
ROLLBACK;
