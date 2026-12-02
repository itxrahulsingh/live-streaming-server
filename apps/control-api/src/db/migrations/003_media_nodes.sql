-- Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

CREATE TABLE IF NOT EXISTS media_nodes (
  node_id TEXT PRIMARY KEY,
  node_type TEXT NOT NULL CHECK (node_type IN ('livekit', 'srs', 'turn')),
  region TEXT NOT NULL,
  host TEXT,
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metrics JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS media_nodes_region_idx ON media_nodes(region, node_type);
CREATE INDEX IF NOT EXISTS media_nodes_heartbeat_idx ON media_nodes(last_heartbeat_at DESC);
