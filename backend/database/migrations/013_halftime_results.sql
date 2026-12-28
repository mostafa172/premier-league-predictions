-- Null means unknown. In particular, a verified 0–0 is a real score.
ALTER TABLE fixtures
  ADD COLUMN halftime_home SMALLINT,
  ADD COLUMN halftime_away SMALLINT,
  ADD COLUMN halftime_pending BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT regulation_halftime_pair CHECK (
    (halftime_home IS NULL AND halftime_away IS NULL)
    OR (halftime_home IS NOT NULL AND halftime_away IS NOT NULL
      AND status = 'finished' AND home_score IS NOT NULL AND away_score IS NOT NULL
      AND halftime_home BETWEEN 0 AND home_score
      AND halftime_away BETWEEN 0 AND away_score)
  );

-- Run after fixture_bonus_settlement. A missing split can be retried
-- independently of full-time scoring and next week's menu publication.
CREATE FUNCTION track_halftime_result() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'finished' OR (TG_OP = 'UPDATE' AND
       (NEW.home_team_id, NEW.away_team_id) IS DISTINCT FROM
       (OLD.home_team_id, OLD.away_team_id)) THEN
    NEW.halftime_home := NULL;
    NEW.halftime_away := NULL;
  END IF;
  NEW.halftime_pending := NEW.gameweek >= 19 AND NEW.status = 'finished'
    AND NEW.sync_source IS NOT DISTINCT FROM 'football-data'
    AND NEW.external_id IS NOT NULL AND COALESCE(NEW.competition_code, 'PL') = 'PL'
    AND NEW.halftime_home IS NULL;
  IF TG_OP = 'UPDATE' AND NEW.status = 'finished' AND NEW.gameweek >= 19
     AND (NEW.halftime_home, NEW.halftime_away)
       IS DISTINCT FROM (OLD.halftime_home, OLD.halftime_away) THEN
    NEW.scoring_pending := TRUE;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER fixture_halftime_result
BEFORE INSERT OR UPDATE OF status, home_score, away_score, halftime_home, halftime_away,
  gameweek, home_team_id, away_team_id, sync_source, external_id, competition_code
ON fixtures FOR EACH ROW EXECUTE FUNCTION track_halftime_result();

UPDATE fixtures SET halftime_pending = TRUE
 WHERE gameweek >= 19 AND status = 'finished' AND sync_source = 'football-data'
   AND external_id IS NOT NULL AND COALESCE(competition_code, 'PL') = 'PL';
