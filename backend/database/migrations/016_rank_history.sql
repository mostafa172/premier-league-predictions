-- Match standings.ts across the full field. A player who skips this week
-- keeps their cumulative points but has no weekly rank. Earlier rounds may
-- still have open fixtures, so include the scores already earned in them.
CREATE VIEW revised_ranks AS
WITH totals AS (
  SELECT s.user_id, w.gameweek,
    COALESCE(SUM(s.total_points) FILTER (WHERE s.gameweek = w.gameweek), 0)::integer AS weekly_points,
    SUM(s.total_points)::integer AS overall_points
  FROM settled_gameweeks w
  JOIN weekly_scores s ON s.gameweek <= w.gameweek
  GROUP BY s.user_id, w.gameweek
)
SELECT t.*,
  CASE WHEN weekly_points > 0 THEN ROW_NUMBER() OVER (
    PARTITION BY gameweek ORDER BY weekly_points DESC, u.username, u.id
  )::integer END AS weekly_rank,
  CASE WHEN overall_points > 0 THEN ROW_NUMBER() OVER (
    PARTITION BY gameweek ORDER BY overall_points DESC, u.username, u.id
  )::integer END AS overall_rank
FROM totals t JOIN users u ON u.id = t.user_id;

-- One immutable observation per gameweek, even if the field was empty.
-- Store only numeric player IDs, positions and points. Keep historical
-- weeks explicitly undated so a later correction cannot create an original.
CREATE TABLE rank_snapshots (
  gameweek integer PRIMARY KEY CHECK (gameweek BETWEEN 1 AND 38),
  captured_at timestamptz,
  standings jsonb,
  CHECK ((captured_at IS NULL) = (standings IS NULL)),
  CHECK (jsonb_typeof(standings) = 'array')
);

LOCK TABLE fixtures IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO rank_snapshots (gameweek) SELECT gameweek FROM settled_gameweeks;

CREATE FUNCTION capture_settled_ranks() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  -- Two last fixtures can settle concurrently. The second transaction must
  -- see the first commit before testing eligibility under READ COMMITTED.
  PERFORM pg_advisory_xact_lock(hashtext('global-rank-snapshot'));
  INSERT INTO rank_snapshots (gameweek, captured_at, standings)
  SELECT w.gameweek, clock_timestamp(),
    COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'gameweek' ORDER BY r.user_id)
              FROM revised_ranks r WHERE r.gameweek = w.gameweek), '[]'::jsonb)
  FROM settled_gameweeks w
  WHERE NOT EXISTS (SELECT 1 FROM rank_snapshots s WHERE s.gameweek = w.gameweek)
  ON CONFLICT (gameweek) DO NOTHING;
END $$;

CREATE FUNCTION snapshot_after_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM capture_settled_ranks();
  RETURN NULL;
END $$;

-- Evaluate the final state at commit. Moving or postponing the last open
-- fixture can also complete a round.
CREATE CONSTRAINT TRIGGER snapshot_settled_ranks
AFTER UPDATE OF gameweek, status, bonus_deferred, scoring_pending ON fixtures
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
WHEN ((OLD.gameweek, OLD.status, OLD.bonus_deferred, OLD.scoring_pending)
  IS DISTINCT FROM (NEW.gameweek, NEW.status, NEW.bonus_deferred, NEW.scoring_pending))
EXECUTE FUNCTION snapshot_after_settlement();

-- Preserve original positions even if a correction removes all of a
-- player's points. Reopened weeks reappear after the next settlement.
CREATE VIEW rank_history AS
WITH observed AS (
  SELECT s.gameweek, s.captured_at, p.*
  FROM rank_snapshots s
  CROSS JOIN LATERAL jsonb_to_recordset(s.standings) AS p(
    user_id integer, weekly_rank integer, overall_rank integer,
    weekly_points integer, overall_points integer
  )
)
SELECT user_id, gameweek, r.weekly_rank, r.overall_rank,
  COALESCE(r.weekly_points, 0) AS weekly_points,
  COALESCE(r.overall_points, 0) AS overall_points,
  o.weekly_rank AS original_weekly_rank,
  o.overall_rank AS original_overall_rank,
  o.weekly_points AS original_weekly_points,
  o.overall_points AS original_overall_points,
  o.captured_at
FROM revised_ranks r FULL JOIN observed o USING (user_id, gameweek)
JOIN settled_gameweeks USING (gameweek);
