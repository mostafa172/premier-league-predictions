-- A suspended Twin Double is still reserved if its other pick is locked
-- and there is an open fixture to move to. The last alternative can expire
-- just by reaching kickoff, so sync and prediction saves also run this check.
CREATE OR REPLACE FUNCTION release_expired_twins() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  released integer;
  cutoff timestamp := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  WITH expired AS (
    SELECT p.user_id, f.gameweek
    FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
    WHERE p.special = 'twin_double' AND f.bonus_deferred
      AND NOT (
        EXISTS (
          SELECT 1 FROM predictions other JOIN fixtures partner ON partner.id = other.fixture_id
          WHERE other.user_id = p.user_id AND other.special = 'twin_double'
            AND partner.gameweek = f.gameweek AND NOT partner.bonus_deferred
            AND (partner.status <> 'upcoming' OR LEAST(partner.deadline, partner.match_date) <= cutoff)
        )
        AND EXISTS (
          SELECT 1 FROM fixtures candidate
          WHERE candidate.gameweek = f.gameweek AND NOT candidate.bonus_deferred
            AND candidate.status = 'upcoming' AND LEAST(candidate.deadline, candidate.match_date) > cutoff
        )
      )
  )
  UPDATE predictions p
     SET special = NULL, is_double = NOT f.bonus_deferred
    FROM fixtures f JOIN expired e ON e.gameweek = f.gameweek
   WHERE p.fixture_id = f.id AND p.user_id = e.user_id AND p.special = 'twin_double';
  GET DIAGNOSTICS released = ROW_COUNT;
  RETURN released;
END $$;

-- Migration 009 marks changed scores for settlement. Replacing a team
-- or moving a finished special within GW19–38 needs a recalculation too.
CREATE OR REPLACE FUNCTION mark_special_rescore() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'finished' AND EXISTS (
    SELECT 1 FROM predictions WHERE fixture_id = NEW.id AND special IS NOT NULL
  ) THEN
    NEW.scoring_pending := TRUE;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER special_rescore
BEFORE UPDATE OF gameweek, home_team_id, away_team_id ON fixtures
FOR EACH ROW WHEN (
  (NEW.gameweek, NEW.home_team_id, NEW.away_team_id)
    IS DISTINCT FROM (OLD.gameweek, OLD.home_team_id, OLD.away_team_id)
)
EXECUTE FUNCTION mark_special_rescore();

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

  -- The regular bonus belongs to the player. Clear only special fields here,
  -- leaving migration 010 to clear the primary bonus if its menu was removed.
  UPDATE predictions
     SET special = NULL, backup_home = NULL, backup_away = NULL, second_bonus_pick = NULL,
         is_double = is_double AND NOT NEW.bonus_deferred AND NEW.gameweek = OLD.gameweek
                     AND special NOT IN ('triple', 'twin_double'),
         points = points - bonus_points, bonus_points = 0
   WHERE fixture_id = NEW.id AND special IS NOT NULL
     AND (replaced OR special <> 'twin_double');

  IF NEW.bonus_deferred THEN
    PERFORM release_expired_twins();
  END IF;
  RETURN NEW;
END $$;

-- PostgreSQL runs same-kind triggers alphabetically. Release Boosts before
-- clear_fixture_bonus_picks (010) can null out their required primary choice.
CREATE TRIGGER clear_allocated_specials
AFTER UPDATE OF gameweek, home_team_id, away_team_id, bonus_deferred ON fixtures
FOR EACH ROW WHEN (
  (NEW.bonus_deferred AND NOT OLD.bonus_deferred)
  OR (NEW.gameweek, NEW.home_team_id, NEW.away_team_id)
    IS DISTINCT FROM (OLD.gameweek, OLD.home_team_id, OLD.away_team_id)
)
EXECUTE FUNCTION refund_fixture_specials();
