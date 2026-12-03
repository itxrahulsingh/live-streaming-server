-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
-- Per-app outbound webhook endpoints — the platform delivers room/participant
-- lifecycle events to customer backend URLs via signed HTTP POST.

CREATE TABLE IF NOT EXISTS app_webhook_endpoints (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id       UUID        NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  url          TEXT        NOT NULL,
  secret       TEXT        NOT NULL,          -- HMAC-SHA256 signing secret (stored hashed in future; plaintext for now)
  description  TEXT,
  -- Comma-separated event filter. NULL = receive all events.
  events       TEXT[],
  status       TEXT        NOT NULL DEFAULT 'active'
                           CHECK (status IN ('active', 'disabled')),
  -- Delivery health tracking
  last_success_at   TIMESTAMPTZ,
  last_failure_at   TIMESTAMPTZ,
  last_error        TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS app_webhook_endpoints_app_idx
  ON app_webhook_endpoints(app_id)
  WHERE status = 'active';

-- Delivery log — one row per attempt, pruned after 7 days.
CREATE TABLE IF NOT EXISTS outbound_webhook_deliveries (
  id              BIGSERIAL   PRIMARY KEY,
  endpoint_id     UUID        NOT NULL REFERENCES app_webhook_endpoints(id) ON DELETE CASCADE,
  event_type      TEXT        NOT NULL,
  session_id      UUID,
  payload         JSONB       NOT NULL,
  attempt         INTEGER     NOT NULL DEFAULT 1,
  status_code     INTEGER,
  success         BOOLEAN     NOT NULL DEFAULT false,
  error           TEXT,
  duration_ms     INTEGER,
  delivered_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS outbound_deliveries_endpoint_idx
  ON outbound_webhook_deliveries(endpoint_id, delivered_at DESC);

-- Plain index on delivered_at supports time-range prune queries efficiently.
CREATE INDEX IF NOT EXISTS outbound_deliveries_prune_idx
  ON outbound_webhook_deliveries(delivered_at);
