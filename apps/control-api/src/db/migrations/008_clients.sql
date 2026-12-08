-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
-- Migration 008: Client accounts — self-contained identity separate from admin_users.
-- Clients own apps and have a subscription at the account level (not per-app).

-- ── Clients ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS clients (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email            TEXT        NOT NULL UNIQUE,
  password_hash    TEXT,                        -- NULL until invite accepted
  name             TEXT        NOT NULL,
  company          TEXT,
  status           TEXT        NOT NULL DEFAULT 'invited'
                               CHECK (status IN ('invited','active','suspended')),
  invite_token     TEXT        UNIQUE,          -- one-time token, cleared on accept
  invite_expires_at TIMESTAMPTZ,
  last_login_at    TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS clients_email_idx        ON clients(email);
CREATE INDEX IF NOT EXISTS clients_invite_token_idx ON clients(invite_token) WHERE invite_token IS NOT NULL;

-- ── Link apps to a client ─────────────────────────────────────────────────────
-- Existing admin-created apps remain with client_id = NULL (backward compat).
ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES clients(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS applications_client_idx ON applications(client_id) WHERE client_id IS NOT NULL;

-- ── Client-level subscriptions ────────────────────────────────────────────────
-- app_subscriptions now supports both per-app (legacy) and per-client rows.
-- Exactly one of app_id / client_id must be set; enforced via CHECK.
ALTER TABLE app_subscriptions
  ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES clients(id) ON DELETE CASCADE;

-- Drop the old NOT NULL on app_id so client rows can omit it.
-- Use a CHECK to ensure at least one side is populated.
ALTER TABLE app_subscriptions
  ALTER COLUMN app_id DROP NOT NULL;

ALTER TABLE app_subscriptions
  DROP CONSTRAINT IF EXISTS app_subscriptions_one_owner;

ALTER TABLE app_subscriptions
  ADD CONSTRAINT app_subscriptions_one_owner
  CHECK (
    (app_id IS NOT NULL AND client_id IS NULL) OR
    (app_id IS NULL     AND client_id IS NOT NULL)
  );

-- Unique: one active subscription per client
CREATE UNIQUE INDEX IF NOT EXISTS app_subscriptions_client_active_idx
  ON app_subscriptions(client_id) WHERE client_id IS NOT NULL AND status IN ('active','trial');

-- ── Usage rollup: add client_id column ───────────────────────────────────────
-- Existing rows stay as app-level; new client rows aggregate across all their apps.
ALTER TABLE usage_monthly
  ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES clients(id) ON DELETE CASCADE;
