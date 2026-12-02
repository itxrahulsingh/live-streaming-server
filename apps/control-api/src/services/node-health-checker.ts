// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Active health checker — probes each node's health_url every 30s.
// Also marks nodes with no heartbeat >90s as unreachable.

import type { Pool } from "pg";

type Logger = {
  info:  (obj: unknown, msg?: string) => void;
  warn:  (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
};

type NodeRow = {
  node_id:   string;
  node_type: string;
  region:    string;
  host:      string | null;
  health_url: string | null;
  consecutive_failures: number;
};

const PROBE_TIMEOUT_MS   = 5_000;   // per-request timeout
const DEGRADED_THRESHOLD = 2;       // failures before degraded
const DEAD_THRESHOLD     = 5;       // failures before unreachable
const HISTORY_KEEP       = 100;     // rows kept per node
const HEARTBEAT_DEAD_SECS = 90;     // no heartbeat → unreachable

async function probeNode(url: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    const latencyMs = Date.now() - start;
    if (res.ok) return { ok: true, latencyMs };
    return { ok: false, latencyMs, error: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: String(err) };
  }
}

async function checkNode(db: Pool, node: NodeRow, log: Logger): Promise<void> {
  // If no health_url, derive a sensible default from host + node_type
  let url = node.health_url;
  if (!url && node.host) {
    if (node.node_type === "rtc") url = `http://${node.host}:7880/`;
    else if (node.node_type === "srs") url = `http://${node.host}:1985/api/v1/versions`;
    else if (node.node_type === "turn") url = null; // TURN has no HTTP healthz
  }

  if (!url) {
    // No URL to probe — mark based purely on heartbeat (handled by stale-node sweep below)
    return;
  }

  const { ok, latencyMs, error } = await probeNode(url);

  const newFailures = ok ? 0 : node.consecutive_failures + 1;
  let newStatus: string;
  if (ok) {
    newStatus = "healthy";
  } else if (newFailures >= DEAD_THRESHOLD) {
    newStatus = "unreachable";
  } else if (newFailures >= DEGRADED_THRESHOLD) {
    newStatus = "degraded";
  } else {
    newStatus = node.consecutive_failures >= DEGRADED_THRESHOLD ? "degraded" : "healthy";
  }

  await db.query(
    `UPDATE media_nodes
     SET status = $1, consecutive_failures = $2,
         last_check_at = NOW(), last_check_error = $3, updated_at = NOW()
     WHERE node_id = $4`,
    [newStatus, newFailures, error ?? null, node.node_id],
  );

  // Record history, trim to last N rows
  await db.query(
    `INSERT INTO node_health_history (node_id, ok, latency_ms, error)
     VALUES ($1, $2, $3, $4)`,
    [node.node_id, ok, latencyMs, error ?? null],
  );
  await db.query(
    `DELETE FROM node_health_history
     WHERE node_id = $1 AND id NOT IN (
       SELECT id FROM node_health_history WHERE node_id = $1
       ORDER BY checked_at DESC LIMIT $2
     )`,
    [node.node_id, HISTORY_KEEP],
  );

  if (!ok) {
    log.warn({ nodeId: node.node_id, error, failures: newFailures, status: newStatus }, "node health check failed");
  }
}

async function markStaleNodes(db: Pool, log: Logger): Promise<void> {
  const result = await db.query(
    `UPDATE media_nodes
     SET status = 'unreachable', updated_at = NOW()
     WHERE last_heartbeat_at < NOW() - ($1 || ' seconds')::interval
       AND status NOT IN ('unreachable')
     RETURNING node_id`,
    [HEARTBEAT_DEAD_SECS],
  );
  if ((result.rowCount ?? 0) > 0) {
    log.warn({ nodes: result.rows.map((r: { node_id: string }) => r.node_id) }, "nodes marked unreachable due to missed heartbeats");
  }
}

export function startNodeHealthChecker(
  db: Pool,
  log: Logger,
  intervalMs = 30_000,
): ReturnType<typeof setInterval> {
  async function runCycle(): Promise<void> {
    try {
      await markStaleNodes(db, log);

      const result = await db.query(
        `SELECT node_id, node_type, region, host, health_url, consecutive_failures
         FROM media_nodes ORDER BY node_id`,
      );
      const nodes = result.rows as NodeRow[];

      // Probe all nodes concurrently (each has its own timeout)
      await Promise.allSettled(nodes.map(n => checkNode(db, n, log)));
    } catch (err) {
      log.error({ err }, "node health check cycle failed");
    }
  }

  const timer = setInterval(() => { void runCycle(); }, intervalMs);
  timer.unref();
  // Run once immediately at startup (after a short delay so DB is ready)
  setTimeout(() => { void runCycle(); }, 5_000).unref();
  return timer;
}
