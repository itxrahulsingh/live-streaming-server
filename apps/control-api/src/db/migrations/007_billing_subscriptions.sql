-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
-- Migration 007: Subscription plans, app subscriptions, and usage metering tables.

-- ── Subscription plans ────────────────────────────────────────────────────────
-- Defines the available plans (free, starter, pro, enterprise + custom).
-- Limits are enforced at the API layer; NULL means unlimited.

CREATE TABLE IF NOT EXISTS subscription_plans (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT        NOT NULL UNIQUE,     -- e.g. "free", "starter", "pro", "enterprise"
  display_name     TEXT        NOT NULL,
  price_usd_month  NUMERIC(10,2) NOT NULL DEFAULT 0,
  -- Hard limits (NULL = unlimited)
  max_sessions_per_month   INTEGER,
  max_participants_per_session INTEGER,
  max_recording_minutes_per_month INTEGER,
  max_apps                 INTEGER,
  -- Feature toggles included in plan
  egress_enabled           BOOLEAN NOT NULL DEFAULT FALSE,
  hls_enabled              BOOLEAN NOT NULL DEFAULT FALSE,
  webhooks_enabled         BOOLEAN NOT NULL DEFAULT TRUE,
  screen_share_enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  -- Overage billing (NULL = hard block, no overage allowed)
  overage_price_per_minute NUMERIC(10,4),
  sort_order               INTEGER NOT NULL DEFAULT 0,
  is_public                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default plans
INSERT INTO subscription_plans
  (name, display_name, price_usd_month, max_sessions_per_month, max_participants_per_session,
   max_recording_minutes_per_month, max_apps, egress_enabled, hls_enabled, sort_order)
VALUES
  ('free',       'Free',       0,     100,  10,    NULL,  1,  FALSE, FALSE, 0),
  ('starter',    'Starter',    29,    1000, 25,    120,   3,  TRUE,  FALSE, 1),
  ('pro',        'Pro',        99,    5000, 100,   600,   10, TRUE,  TRUE,  2),
  ('enterprise', 'Enterprise', 499,   NULL, NULL,  NULL,  NULL, TRUE, TRUE, 3)
ON CONFLICT (name) DO NOTHING;

-- ── App subscriptions ─────────────────────────────────────────────────────────
-- Each application is on exactly one plan at any time.
-- Multiple billing_period rows track history.

CREATE TABLE IF NOT EXISTS app_subscriptions (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id           UUID        NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  plan_id          UUID        NOT NULL REFERENCES subscription_plans(id),
  status           TEXT        NOT NULL DEFAULT 'active'
                               CHECK (status IN ('active','past_due','cancelled','trial')),
  trial_ends_at    TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT date_trunc('month', NOW()),
  current_period_end   TIMESTAMPTZ NOT NULL DEFAULT (date_trunc('month', NOW()) + INTERVAL '1 month'),
  cancelled_at     TIMESTAMPTZ,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS app_subscriptions_app_active_idx
  ON app_subscriptions(app_id) WHERE status IN ('active','trial');

-- ── Monthly usage rollup ──────────────────────────────────────────────────────
-- Aggregated per-app per-month counters, updated by billing hooks or a nightly job.
-- One row per (app_id, year_month). Upserted on each usage event.

CREATE TABLE IF NOT EXISTS usage_monthly (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id           UUID        NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  year_month       TEXT        NOT NULL,            -- "2026-12" format
  sessions_count   INTEGER     NOT NULL DEFAULT 0,
  participant_minutes INTEGER  NOT NULL DEFAULT 0,
  recording_minutes INTEGER    NOT NULL DEFAULT 0,
  peak_concurrent  INTEGER     NOT NULL DEFAULT 0,
  overage_minutes  INTEGER     NOT NULL DEFAULT 0,
  overage_amount_usd NUMERIC(10,4) NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (app_id, year_month)
);

CREATE INDEX IF NOT EXISTS usage_monthly_app_idx ON usage_monthly(app_id, year_month DESC);

-- ── Billing events log ────────────────────────────────────────────────────────
-- Append-only log of every billable event for auditability.

CREATE TABLE IF NOT EXISTS billing_events (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id           UUID        NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  event_type       TEXT        NOT NULL,  -- "session.started", "participant.minute", "recording.minute"
  session_id       UUID        REFERENCES sessions(id) ON DELETE SET NULL,
  quantity         NUMERIC(10,4) NOT NULL DEFAULT 1,
  unit             TEXT        NOT NULL DEFAULT 'unit',  -- "minute", "session", etc.
  metadata         JSONB,
  occurred_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS billing_events_app_idx ON billing_events(app_id, occurred_at DESC);
