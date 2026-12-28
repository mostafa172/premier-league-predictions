-- Weekly allocations belong to the original round. An unplayed fixture
-- keeps its primary score, even if it moves without a postponement first.
CREATE FUNCTION refund_weekly_allocations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.gameweek <> OLD.gameweek THEN
    -- Let the destination week publish its own menu. The existing AFTER
    -- triggers release specials first, then clear both picks (even if locked).
    NEW.bonus_menu := NULL;
  END IF;

  -- The existing special refund handles Triple, shared specials and the
  -- reserved Twin Double leg. A standalone double has no special row marker.
  UPDATE predictions SET is_double = false
   WHERE fixture_id = OLD.id AND is_double AND special IS NULL;
  RETURN NEW;
END $$;

CREATE TRIGGER refund_weekly_allocations
BEFORE UPDATE OF gameweek, bonus_deferred ON fixtures
FOR EACH ROW WHEN (
  OLD.status <> 'finished' AND (
    NEW.gameweek <> OLD.gameweek OR (NEW.bonus_deferred AND NOT OLD.bonus_deferred)
  )
)
EXECUTE FUNCTION refund_weekly_allocations();

-- PostgreSQL orders AFTER triggers by name when constraints are immediate.
-- Validate the destination only after clear_fixture_bonus_picks has run.
ALTER TRIGGER check_moved_bonus_slots ON fixtures RENAME TO validate_moved_bonus_slots;

-- Repair still-postponed ordinary doubles on upgrades from the earlier build.
UPDATE predictions p SET is_double = false
  FROM fixtures f
 WHERE p.fixture_id = f.id AND f.bonus_deferred AND f.status <> 'finished'
   AND p.is_double AND p.special IS NULL;
