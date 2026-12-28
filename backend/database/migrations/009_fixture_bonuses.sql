-- The complete shared menu is published in one write per fixture.
ALTER TABLE fixtures
  ADD COLUMN bonus_deferred BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN scoring_pending BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN bonus_menu JSONB CHECK (bonus_menu IS NULL OR (
    bonus_menu ? 'choices' AND jsonb_typeof(bonus_menu->'choices') = 'array'
    AND jsonb_array_length(bonus_menu->'choices') = 3
    AND bonus_menu->'choices' @> '[{"points":1},{"points":2},{"points":3}]'::jsonb
  ));

-- Scoring follows the fixture write. Recover interrupted settlements on sync.
CREATE OR REPLACE FUNCTION track_bonus_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.home_team_id, NEW.away_team_id)
    IS DISTINCT FROM (OLD.home_team_id, OLD.away_team_id) THEN
    NEW.bonus_menu := NULL;
  END IF;
  IF TG_OP = 'INSERT' OR (NEW.status, NEW.home_score, NEW.away_score, NEW.gameweek >= 19)
    IS DISTINCT FROM (OLD.status, OLD.home_score, OLD.away_score, OLD.gameweek >= 19) THEN
    NEW.scoring_pending := NEW.status = 'finished';
  END IF;
  IF NEW.status = 'finished' THEN NEW.bonus_deferred := FALSE; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER fixture_bonus_settlement
BEFORE INSERT OR UPDATE OF status, home_score, away_score, gameweek, home_team_id, away_team_id
ON fixtures FOR EACH ROW EXECUTE FUNCTION track_bonus_settlement();
