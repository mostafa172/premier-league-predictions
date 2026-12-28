-- Never silently convert previously played specials or choose which picks to lose.
DO $$ BEGIN
  IF EXISTS (SELECT FROM predictions WHERE special IN ('insurance','twin_boost')) THEN
    RAISE EXCEPTION 'Review retired special allocations before migration 014';
  END IF;
  IF EXISTS (SELECT FROM predictions p JOIN fixtures f ON f.id=p.fixture_id
    WHERE NOT f.bonus_deferred GROUP BY p.user_id,f.gameweek
    HAVING count(p.bonus_pick)+count(p.second_bonus_pick)>10) THEN
    RAISE EXCEPTION 'Review gameweeks with more than ten bonus picks before migration 014';
  END IF;
END $$;

-- Keep the 011 single-award and Twin Boost constraints attached to their
-- original fields. Transfer single awards without changing overall totals.
ALTER TABLE predictions RENAME COLUMN second_bonus_pick TO legacy_twin_pick;
ALTER TABLE predictions RENAME COLUMN bonus_points TO legacy_bonus_points;
ALTER TABLE predictions
  ADD COLUMN second_bonus_pick smallint,
  ADD COLUMN bonus_points smallint NOT NULL DEFAULT 0,
  ADD CONSTRAINT active_special CHECK (special NOT IN ('insurance','twin_boost')),
  ADD CONSTRAINT distinct_bonus_choices CHECK (second_bonus_pick IS NULL OR
    (bonus_pick IS NOT NULL AND second_bonus_pick BETWEEN 1 AND 3 AND second_bonus_pick <> bonus_pick)),
  ADD COLUMN base_bonus_points smallint GENERATED ALWAYS AS
    (CASE WHEN special='bonus_boost' THEN bonus_points/2 ELSE bonus_points END) STORED,
  ADD COLUMN bonus_hits smallint GENERATED ALWAYS AS
    (CASE WHEN bonus_points=0 THEN 0
          WHEN bonus_points=(bonus_pick+second_bonus_pick)*(CASE WHEN special='bonus_boost' THEN 2 ELSE 1 END)
          THEN 2 ELSE 1 END) STORED,
  ADD CONSTRAINT weekly_bonus_award CHECK (
    points >= bonus_points AND (bonus_points=0 OR (bonus_pick IS NOT NULL
      AND (special IS DISTINCT FROM 'bonus_boost' OR bonus_points%2=0)
      AND base_bonus_points IN (bonus_pick, coalesce(second_bonus_pick,bonus_pick),
        bonus_pick+coalesce(second_bonus_pick,0)))));

UPDATE predictions SET bonus_points=legacy_bonus_points, legacy_bonus_points=0 WHERE legacy_bonus_points<>0;
ALTER TABLE predictions ADD CONSTRAINT legacy_bonus_unused CHECK (legacy_bonus_points=0 AND legacy_twin_pick IS NULL);

CREATE OR REPLACE FUNCTION validate_bonus_pick() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target fixtures%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.bonus_pick IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.bonus_pick IS NOT DISTINCT FROM OLD.bonus_pick
    AND NEW.second_bonus_pick IS NOT DISTINCT FROM OLD.second_bonus_pick
    AND NEW.fixture_id = OLD.fixture_id THEN RETURN NEW; END IF;

  SELECT * INTO target FROM fixtures WHERE id = NEW.fixture_id FOR SHARE;
  -- A pairing replacement or return to classic scoring invalidates the old pick.
  IF NEW.bonus_pick IS NULL AND (target.bonus_menu IS NULL OR target.gameweek < 19 OR target.bonus_deferred) THEN
    RETURN NEW;
  END IF;
  IF target.gameweek < 19 OR target.bonus_deferred OR target.status <> 'upcoming'
    OR LEAST(target.deadline, target.match_date) <= clock_timestamp() AT TIME ZONE 'UTC'
    OR target.bonus_menu IS NULL
    OR (NEW.bonus_pick IS NOT NULL AND NOT (target.bonus_menu->'choices'
        @> jsonb_build_array(jsonb_build_object('points', NEW.bonus_pick))))
    OR (NEW.second_bonus_pick IS NOT NULL AND NOT (target.bonus_menu->'choices'
        @> jsonb_build_array(jsonb_build_object('points', NEW.second_bonus_pick)))) THEN
    RAISE EXCEPTION 'Bonus pick unavailable for this fixture'
      USING ERRCODE = '23514', CONSTRAINT = 'bonus_pick_allowed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER prediction_second_pick
BEFORE UPDATE OF second_bonus_pick ON predictions
FOR EACH ROW EXECUTE FUNCTION validate_bonus_pick();

CREATE OR REPLACE FUNCTION clear_invalid_bonus_picks() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE predictions SET bonus_pick = NULL, second_bonus_pick = NULL,
    special = CASE WHEN special = 'bonus_boost' THEN NULL ELSE special END,
    points = points - bonus_points, bonus_points = 0
    WHERE fixture_id = NEW.id AND bonus_pick IS NOT NULL;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION refund_fixture_specials() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  replaced boolean := (NEW.gameweek, NEW.home_team_id, NEW.away_team_id)
    IS DISTINCT FROM (OLD.gameweek, OLD.home_team_id, OLD.away_team_id);
BEGIN
  IF replaced THEN
    -- The other target keeps its regular 2×, including any earned points.
    UPDATE predictions partner
       SET special = NULL, is_double = NOT f.bonus_deferred
      FROM fixtures f, predictions original
     WHERE original.fixture_id = NEW.id AND original.special = 'twin_double'
       AND partner.user_id = original.user_id AND partner.special = 'twin_double'
       AND partner.fixture_id = f.id AND f.id <> NEW.id AND f.gameweek = OLD.gameweek;
  END IF;

  UPDATE predictions
     SET special = NULL, backup_home = NULL, backup_away = NULL,
         is_double = is_double AND NOT NEW.bonus_deferred AND NEW.gameweek = OLD.gameweek
                     AND special NOT IN ('triple', 'twin_double'),
         points = points - bonus_points, bonus_points = 0
   WHERE fixture_id = NEW.id AND special IS NOT NULL
     AND (replaced OR special <> 'twin_double');

  IF NEW.bonus_deferred THEN
    UPDATE predictions SET bonus_pick = NULL, second_bonus_pick = NULL,
      points = points - bonus_points, bonus_points = 0
      WHERE fixture_id = NEW.id AND bonus_pick IS NOT NULL;
    PERFORM release_expired_twins();
  END IF;
  RETURN NEW;
END $$;

UPDATE predictions p SET bonus_pick=NULL, second_bonus_pick=NULL, special=
  CASE WHEN special='bonus_boost' THEN NULL ELSE special END, points=points-bonus_points, bonus_points=0
  FROM fixtures f WHERE f.id=p.fixture_id AND f.bonus_deferred AND p.bonus_pick IS NOT NULL;

-- Serialize on the player row and validate the final shape of a swap.
CREATE FUNCTION check_weekly_bonus_limit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  player integer;
  affected integer;
  week_number integer;
BEGIN
  IF TG_TABLE_NAME='fixtures' THEN
    week_number := NEW.gameweek;
  ELSE
    affected := NEW.user_id;
    SELECT gameweek INTO week_number FROM fixtures WHERE id=NEW.fixture_id;
  END IF;
  FOR player IN SELECT DISTINCT p.user_id FROM predictions p JOIN fixtures f ON f.id=p.fixture_id
    WHERE f.gameweek=week_number AND p.bonus_pick IS NOT NULL
      AND (affected IS NULL OR p.user_id=affected)
    ORDER BY p.user_id
  LOOP
    PERFORM 1 FROM users WHERE id=player FOR NO KEY UPDATE;
    IF (SELECT count(p.bonus_pick)+count(p.second_bonus_pick)
      FROM predictions p JOIN fixtures f ON f.id=p.fixture_id
      WHERE p.user_id=player AND f.gameweek=week_number AND NOT f.bonus_deferred)>10 THEN
      RAISE EXCEPTION 'At most ten bonus picks per gameweek'
        USING ERRCODE='23514', CONSTRAINT='weekly_bonus_limit';
    END IF;
  END LOOP;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER check_bonus_slots
AFTER INSERT OR UPDATE OF user_id,fixture_id,bonus_pick,second_bonus_pick ON predictions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.bonus_pick IS NOT NULL)
EXECUTE FUNCTION check_weekly_bonus_limit();

CREATE CONSTRAINT TRIGGER check_moved_bonus_slots
AFTER UPDATE OF gameweek ON fixtures DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
WHEN (NEW.gameweek IS DISTINCT FROM OLD.gameweek)
EXECUTE FUNCTION check_weekly_bonus_limit();
