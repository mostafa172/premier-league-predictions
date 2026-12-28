-- The assigned gameweek determines the rules, even when kickoff or
-- settlement moves. PostgreSQL also derives the value for existing rows.
ALTER TABLE fixtures
  ADD COLUMN scoring_version TEXT GENERATED ALWAYS AS (
    CASE WHEN gameweek < 19 THEN 'classic' ELSE 'gw19' END
  ) STORED NOT NULL;
