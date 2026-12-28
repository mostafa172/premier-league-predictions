-- Run on an empty, migrated disposable database.
BEGIN;
INSERT INTO users (id,username,email,password) VALUES (1,'Player','player@example.invalid','unused');
INSERT INTO teams (id,name,abbreviation) VALUES (1,'Home','H'), (2,'Away','A');
INSERT INTO fixtures (id,home_team_id,away_team_id,match_date,deadline,gameweek,bonus_menu)
VALUES (1,1,2,now()+interval '2 days',now()+interval '2 days',19,
  '{"choices":[{"points":1},{"points":2},{"points":3}]}');
INSERT INTO predictions(user_id,fixture_id,predicted_home_score,predicted_away_score) VALUES(1,1,2,1);
DO $$ BEGIN
  IF EXISTS (SELECT FROM bonus_menu_protection WHERE fixture_id=1)
    THEN RAISE EXCEPTION 'A score alone must not lock bonuses'; END IF;
END $$;
UPDATE predictions SET bonus_pick=1,second_bonus_pick=3,special='bonus_boost' WHERE fixture_id=1;
UPDATE predictions SET bonus_pick=NULL,second_bonus_pick=NULL,special=NULL WHERE fixture_id=1;
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM bonus_menu_protection WHERE fixture_id=1)
    THEN RAISE EXCEPTION 'Removing boosted picks must not reopen a menu'; END IF;
END $$;
ROLLBACK;
