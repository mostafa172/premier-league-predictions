CREATE TABLE IF NOT EXISTS audit_events (
  id BIGSERIAL PRIMARY KEY,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  request_id UUID NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('api', 'sync', 'browser', 'system')),
  action TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure', 'aborted', 'skipped')),
  -- Keep historical IDs even after account removal.
  actor_id INTEGER,
  status SMALLINT,
  duration_ms INTEGER,
  details JSONB NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS audit_events_actor ON audit_events (actor_id, id DESC);
CREATE INDEX IF NOT EXISTS audit_events_request ON audit_events (request_id);
CREATE INDEX IF NOT EXISTS audit_events_time ON audit_events (occurred_at);
CREATE INDEX IF NOT EXISTS audit_events_failures ON audit_events (id DESC) WHERE outcome <> 'success';
