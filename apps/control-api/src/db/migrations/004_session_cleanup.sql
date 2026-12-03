-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
-- Adds the schema support needed by the session cleanup job.
-- The job itself runs in-process (services/session-cleanup.ts).

-- Track cleanup runs for observability
CREATE TABLE IF NOT EXISTS cleanup_runs (
  id            BIGSERIAL   PRIMARY KEY,
  run_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  stale_ended   INTEGER     NOT NULL DEFAULT 0,  -- pending → ended (no room_started in N min)
  orphan_closed INTEGER     NOT NULL DEFAULT 0,  -- active → ended (no room_finished, departed > timeout)
  ps_closed     INTEGER     NOT NULL DEFAULT 0,  -- open participant_sessions force-closed
  duration_ms   INTEGER
);

-- Partial index used by the cleanup job to find candidate sessions quickly
CREATE INDEX IF NOT EXISTS sessions_stale_pending_idx
  ON sessions(created_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS sessions_stale_active_idx
  ON sessions(updated_at)
  WHERE status = 'active';
