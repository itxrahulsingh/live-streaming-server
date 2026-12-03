-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
-- Per-app rate limit overrides. NULL = use platform defaults.

ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS rate_limit_sessions_max     INTEGER,
  ADD COLUMN IF NOT EXISTS rate_limit_sessions_window  INTEGER,
  ADD COLUMN IF NOT EXISTS rate_limit_tokens_max       INTEGER,
  ADD COLUMN IF NOT EXISTS rate_limit_tokens_window    INTEGER;

COMMENT ON COLUMN applications.rate_limit_sessions_max    IS 'Max session creates per window. NULL = platform default (60).';
COMMENT ON COLUMN applications.rate_limit_sessions_window IS 'Window size in seconds for session limit. NULL = platform default (600).';
COMMENT ON COLUMN applications.rate_limit_tokens_max      IS 'Max token issues per window. NULL = platform default (300).';
COMMENT ON COLUMN applications.rate_limit_tokens_window   IS 'Window size in seconds for token limit. NULL = platform default (60).';
