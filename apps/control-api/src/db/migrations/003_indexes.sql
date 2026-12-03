-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
-- Performance indexes for hot query paths.
-- All CREATE INDEX statements are idempotent (IF NOT EXISTS).

-- ── sessions ──────────────────────────────────────────────────────────────────

-- Analytics bucketing: WHERE created_at >= NOW() - interval
CREATE INDEX IF NOT EXISTS sessions_created_at_idx
  ON sessions(created_at DESC);

-- Rooms list: ORDER BY created_at DESC — covers the common admin list query
-- (app_id, status composite already exists; this covers unfiltered lists)

-- Active sessions only — used by dashboard stats and cleanup job
CREATE INDEX IF NOT EXISTS sessions_active_idx
  ON sessions(created_at DESC)
  WHERE status IN ('pending', 'active');

-- Analytics by room type with time filter
CREATE INDEX IF NOT EXISTS sessions_room_type_created_idx
  ON sessions(room_type, created_at DESC);

-- ── participant_sessions ──────────────────────────────────────────────────────

-- Usage metering: WHERE app_id = $1 AND joined_at >= $2 (billing queries)
CREATE INDEX IF NOT EXISTS idx_ps_app_joined
  ON participant_sessions(app_id, joined_at DESC);

-- Open sessions (still active) — cleanup job and usage queries
CREATE INDEX IF NOT EXISTS idx_ps_open
  ON participant_sessions(session_id, joined_at)
  WHERE left_at IS NULL;

-- ── webhook_events ────────────────────────────────────────────────────────────

-- Reconciler: unprocessed events ordered by age (already in 001 but ensure it exists)
CREATE INDEX IF NOT EXISTS webhook_events_pending_idx
  ON webhook_events(created_at)
  WHERE processed_at IS NULL AND failed_at IS NULL;

-- Dead-letter listing in admin UI
CREATE INDEX IF NOT EXISTS webhook_events_failed_idx
  ON webhook_events(failed_at DESC)
  WHERE failed_at IS NOT NULL;

-- Room-name lookups from webhook processor
CREATE INDEX IF NOT EXISTS webhook_events_room_idx
  ON webhook_events(room_name)
  WHERE room_name IS NOT NULL;

-- ── audit_events ──────────────────────────────────────────────────────────────

-- Admin audit log: ORDER BY created_at DESC (most common query)
CREATE INDEX IF NOT EXISTS audit_events_created_idx
  ON audit_events(created_at DESC);

-- Resource lookups: WHERE resource_type = $1 AND resource_id = $2
CREATE INDEX IF NOT EXISTS audit_events_resource_idx
  ON audit_events(resource_type, resource_id, created_at DESC)
  WHERE resource_type IS NOT NULL;

-- ── egress_jobs ───────────────────────────────────────────────────────────────

-- Active egress list (already exists, ensure it)
CREATE INDEX IF NOT EXISTS egress_jobs_status_idx
  ON egress_jobs(status)
  WHERE status NOT IN ('complete', 'failed', 'aborted');

-- ── applications ─────────────────────────────────────────────────────────────

-- Credential verification hot path: WHERE credential_prefix = $1
-- (already exists as applications_prefix_idx — no duplicate needed)

-- App lookup by status (admin list with status filter)
CREATE INDEX IF NOT EXISTS applications_status_idx
  ON applications(status, created_at DESC);
