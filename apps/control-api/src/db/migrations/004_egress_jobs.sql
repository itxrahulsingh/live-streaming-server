-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

-- egress_jobs: recording and streaming jobs dispatched to LiveKit Egress
CREATE TABLE IF NOT EXISTS egress_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id),
  egress_id TEXT NOT NULL UNIQUE,
  egress_type TEXT NOT NULL CHECK (egress_type IN ('room_composite', 'track_composite', 'track', 'web', 'rtmp_relay')),
  status TEXT NOT NULL DEFAULT 'starting' CHECK (status IN ('starting', 'active', 'ending', 'complete', 'failed', 'aborted')),
  -- Room composite options
  layout TEXT,
  -- RTMP push destinations (JSON array of {url, stream_key})
  rtmp_destinations JSONB,
  -- S3/file output info (set when recording)
  output_type TEXT CHECK (output_type IN ('file', 'segments', 'stream', 'image_collection')),
  output_url TEXT,
  -- Lifecycle
  started_by TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  error TEXT,
  -- Raw LiveKit response/status snapshots
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS egress_jobs_session_idx ON egress_jobs(session_id, started_at DESC);
CREATE INDEX IF NOT EXISTS egress_jobs_status_idx ON egress_jobs(status) WHERE status NOT IN ('complete', 'failed', 'aborted');
