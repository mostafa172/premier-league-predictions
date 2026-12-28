-- Each published menu has exactly one choice per reward (1, 2, 3).
-- points remains the combined total used by standings and comparisons.
ALTER TABLE predictions
  ADD COLUMN bonus_pick SMALLINT CHECK (bonus_pick BETWEEN 1 AND 3),
  ADD COLUMN bonus_points SMALLINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT prediction_bonus_award CHECK (
    bonus_points = 0 OR (bonus_pick IS NOT NULL AND bonus_points = bonus_pick AND points >= bonus_points)
  );

-- Recheck at write time after lock waits. Settlement changes awards only.
CREATE OR REPLACE FUNCTION validate_bonus_pick() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target fixtures%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.bonus_pick IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.bonus_pick IS NOT DISTINCT FROM OLD.bonus_pick
    AND NEW.fixture_id = OLD.fixture_id THEN RETURN NEW; END IF;

  SELECT * INTO target FROM fixtures WHERE id = NEW.fixture_id FOR SHARE;
  -- A pairing replacement or return to classic scoring invalidates the old pick.
  IF NEW.bonus_pick IS NULL AND (target.bonus_menu IS NULL OR target.gameweek < 19) THEN
    RETURN NEW;
  END IF;
  IF target.gameweek < 19 OR target.bonus_deferred OR target.status <> 'upcoming'
    OR LEAST(target.deadline, target.match_date) <= clock_timestamp() AT TIME ZONE 'UTC'
    OR target.bonus_menu IS NULL
    OR (NEW.bonus_pick IS NOT NULL AND NOT (target.bonus_menu->'choices'
        @> jsonb_build_array(jsonb_build_object('points', NEW.bonus_pick)))) THEN
    RAISE EXCEPTION 'Bonus pick unavailable for this fixture'
      USING ERRCODE = '23514', CONSTRAINT = 'bonus_pick_allowed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER prediction_bonus_pick
BEFORE INSERT OR UPDATE OF bonus_pick, fixture_id ON predictions
FOR EACH ROW EXECUTE FUNCTION validate_bonus_pick();

CREATE OR REPLACE FUNCTION clear_invalid_bonus_picks() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE predictions SET bonus_pick = NULL, points = points - bonus_points, bonus_points = 0
    WHERE fixture_id = NEW.id AND bonus_pick IS NOT NULL;
  RETURN NEW;
END $$;

-- Migration 009 clears the menu when either club changes. Never transfer
-- an old tier selection to an unrelated replacement match.
CREATE TRIGGER clear_fixture_bonus_picks
AFTER UPDATE ON fixtures FOR EACH ROW
WHEN ((OLD.bonus_menu IS NOT NULL AND NEW.bonus_menu IS NULL)
   OR (OLD.gameweek >= 19 AND NEW.gameweek < 19))
EXECUTE FUNCTION clear_invalid_bonus_picks();
