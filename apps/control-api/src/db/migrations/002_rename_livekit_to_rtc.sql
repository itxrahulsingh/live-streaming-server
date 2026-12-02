-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
-- Renames livekit_room_name -> rtc_room_name and adds webhook dead-letter columns.
-- Safe to run against an existing DB; skipped on fresh installs where 001 already
-- creates the correct column names.

DO $$
BEGIN
  -- Rename column only if the old name still exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sessions' AND column_name = 'livekit_room_name'
  ) THEN
    ALTER TABLE sessions RENAME COLUMN livekit_room_name TO rtc_room_name;

    -- Rename dependent indexes (may or may not exist depending on prior migration state)
    IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'sessions_livekit_room_idx') THEN
      ALTER INDEX sessions_livekit_room_idx RENAME TO sessions_rtc_room_idx;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'sessions_livekit_room_name_key') THEN
      ALTER INDEX sessions_livekit_room_name_key RENAME TO sessions_rtc_room_name_key;
    END IF;
  END IF;
END $$;

-- Add webhook dead-letter columns (idempotent)
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS last_error   TEXT;
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS failed_at    TIMESTAMPTZ;

-- Add pending index that includes failed_at guard (drop old one first if present)
DROP INDEX IF EXISTS webhook_events_processed_idx;
CREATE INDEX IF NOT EXISTS webhook_events_pending_idx
  ON webhook_events(created_at)
  WHERE processed_at IS NULL AND failed_at IS NULL;

-- Expand audit_events actor_type to include 'participant'
ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_actor_type_check;
ALTER TABLE audit_events ADD  CONSTRAINT audit_events_actor_type_check
  CHECK (actor_type IN ('application','admin','system','participant'));

-- Add node health columns that may be missing on older installs
ALTER TABLE media_nodes ADD COLUMN IF NOT EXISTS consecutive_failures INTEGER     NOT NULL DEFAULT 0;
ALTER TABLE media_nodes ADD COLUMN IF NOT EXISTS last_check_at         TIMESTAMPTZ;
ALTER TABLE media_nodes ADD COLUMN IF NOT EXISTS last_check_error      TEXT;
ALTER TABLE media_nodes ADD COLUMN IF NOT EXISTS health_url            TEXT;
