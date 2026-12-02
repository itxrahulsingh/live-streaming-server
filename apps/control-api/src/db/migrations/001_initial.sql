-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
-- Single initial migration — creates the full schema from scratch.
-- Run once on a fresh database (dev or production).

-- ── Core application registry ─────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS applications (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT        NOT NULL,
  credential_hash  TEXT        NOT NULL,
  credential_prefix TEXT       NOT NULL,
  status           TEXT        NOT NULL DEFAULT 'active'
                               CHECK (status IN ('active','suspended','revoked')),
  -- Per-app feature flags and limits (JSONB for schema-free extension)
  features         JSONB       NOT NULL DEFAULT '{
    "egress_enabled":        true,
    "allowed_room_types":    ["one_to_one","group_call","voice_room","pk_battle","broadcast"],
    "max_participants":      null,
    "token_ttl_max":         7200,
    "webhooks_enabled":      true,
    "screen_share_enabled":  true
  }'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS applications_prefix_idx ON applications(credential_prefix);

-- ── Sessions (RTC rooms) ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sessions (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id           UUID        NOT NULL REFERENCES applications(id),
  external_room_id TEXT        NOT NULL,
  room_type        TEXT        NOT NULL
                               CHECK (room_type IN ('one_to_one','group_call','voice_room','pk_battle','broadcast')),
  rtc_room_name    TEXT        NOT NULL UNIQUE,  -- internal room identifier on the media server
  status           TEXT        NOT NULL DEFAULT 'pending'
                               CHECK (status IN ('pending','active','ended','error')),
  host_user_id     TEXT        NOT NULL,
  max_participants INTEGER,
  idempotency_key  TEXT,
  started_at       TIMESTAMPTZ,
  ended_at         TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS sessions_idempotency_idx
  ON sessions(app_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS sessions_app_status_idx ON sessions(app_id, status);
CREATE INDEX IF NOT EXISTS sessions_rtc_room_idx   ON sessions(rtc_room_name);

-- ── Admin users ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS admin_users (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email          TEXT        NOT NULL UNIQUE,
  password_hash  TEXT        NOT NULL,
  role           TEXT        NOT NULL DEFAULT 'operator'
                             CHECK (role IN ('super_admin','operator','viewer')),
  mfa_enabled    BOOLEAN     NOT NULL DEFAULT false,
  status         TEXT        NOT NULL DEFAULT 'active'
                             CHECK (status IN ('active','suspended')),
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Webhook events (durable event inbox) ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS webhook_events (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     TEXT        NOT NULL UNIQUE,
  event_type   TEXT        NOT NULL,
  room_name    TEXT,
  payload      JSONB       NOT NULL,
  processed_at TIMESTAMPTZ,
  failed_at    TIMESTAMPTZ,          -- set after MAX_RETRIES exhausted (dead-letter)
  retry_count  INTEGER     NOT NULL DEFAULT 0,
  last_error   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS webhook_events_pending_idx
  ON webhook_events(created_at)
  WHERE processed_at IS NULL AND failed_at IS NULL;

-- ── Audit events (immutable trail) ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS audit_events (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type    TEXT        NOT NULL
                            CHECK (actor_type IN ('application','admin','system','participant')),
  actor_id      TEXT        NOT NULL,
  action        TEXT        NOT NULL,
  resource_type TEXT,
  resource_id   TEXT,
  metadata      JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_events_actor_idx ON audit_events(actor_id, created_at DESC);

-- ── Media nodes ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS media_nodes (
  node_id               TEXT        PRIMARY KEY,
  node_type             TEXT        NOT NULL CHECK (node_type IN ('rtc', 'srs', 'turn')),
  region                TEXT        NOT NULL,
  host                  TEXT,
  status                TEXT        NOT NULL DEFAULT 'unknown'
                                    CHECK (status IN ('healthy','degraded','unreachable','unknown')),
  consecutive_failures  INTEGER     NOT NULL DEFAULT 0,
  last_heartbeat_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_check_at         TIMESTAMPTZ,
  last_check_error      TEXT,
  health_url            TEXT,       -- HTTP URL to probe, e.g. http://host:7880/healthz
  metrics               JSONB       NOT NULL DEFAULT '{}',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS media_nodes_region_idx    ON media_nodes(region, node_type);
CREATE INDEX IF NOT EXISTS media_nodes_heartbeat_idx ON media_nodes(last_heartbeat_at DESC);

-- Node health check history (last N results per node for trending)
CREATE TABLE IF NOT EXISTS node_health_history (
  id         BIGSERIAL   PRIMARY KEY,
  node_id    TEXT        NOT NULL REFERENCES media_nodes(node_id) ON DELETE CASCADE,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ok         BOOLEAN     NOT NULL,
  latency_ms INTEGER,
  error      TEXT
);

CREATE INDEX IF NOT EXISTS idx_nhh_node_time ON node_health_history(node_id, checked_at DESC);

-- ── Egress jobs (recording and streaming) ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS egress_jobs (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id       UUID        NOT NULL REFERENCES sessions(id),
  egress_id        TEXT        NOT NULL UNIQUE,
  egress_type      TEXT        NOT NULL
                               CHECK (egress_type IN ('room_composite','track_composite','track','web','rtmp_relay')),
  status           TEXT        NOT NULL DEFAULT 'starting'
                               CHECK (status IN ('starting','active','ending','complete','failed','aborted')),
  layout           TEXT,
  rtmp_destinations JSONB,
  output_type      TEXT        CHECK (output_type IN ('file','segments','stream','image_collection')),
  output_url       TEXT,
  started_by       TEXT,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at         TIMESTAMPTZ,
  error            TEXT,
  metadata         JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS egress_jobs_session_idx
  ON egress_jobs(session_id, started_at DESC);
CREATE INDEX IF NOT EXISTS egress_jobs_status_idx
  ON egress_jobs(status) WHERE status NOT IN ('complete','failed','aborted');

-- ── Participant sessions (usage metering) ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS participant_sessions (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    UUID        NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  app_id        UUID        NOT NULL,
  identity      TEXT        NOT NULL,
  role          TEXT        NOT NULL DEFAULT 'guest',
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at       TIMESTAMPTZ,
  duration_secs INTEGER,            -- populated on participant_left; NULL means still active
  is_publisher  BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ps_session ON participant_sessions(session_id);
CREATE INDEX IF NOT EXISTS idx_ps_app     ON participant_sessions(app_id);
CREATE INDEX IF NOT EXISTS idx_ps_joined  ON participant_sessions(joined_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ps_identity_session
  ON participant_sessions(session_id, identity)
  WHERE left_at IS NULL;
