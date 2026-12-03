// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Closes sessions that the media server never sent webhook events for:
//   1. Stale pending  — created > PENDING_TTL_MIN ago, never got room_started
//   2. Orphan active  — last updated > ACTIVE_TTL_MIN ago, never got room_finished
//   3. Open participant_sessions — force-closes rows with no left_at for ended sessions

import type { Pool } from "pg";

type Logger = {
  info:  (obj: unknown, msg?: string) => void;
  warn:  (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
};

// Sessions pending > 10 min with no room_started webhook are almost certainly dead.
const PENDING_TTL_MIN = 10;

// Sessions active but with no update (no participant activity) for > 2 h are orphaned.
// The media server departure_timeout is 20 s, so 2 h is very conservative.
const ACTIVE_TTL_MIN = 120;

export type CleanupResult = {
  staleEnded:   number;
  orphanClosed: number;
  psClosed:     number;
  durationMs:   number;
};

export async function runSessionCleanup(
  db: Pool,
  log: Logger,
): Promise<CleanupResult> {
  const start = Date.now();

  // ── 1. Stale pending sessions ──────────────────────────────────────────────
  // These were created but room_started never arrived (client crashed before joining,
  // network issue, or media server rejected the room create call).
  const stalePending = await db.query<{ id: string; rtc_room_name: string }>(
    `UPDATE sessions
        SET status     = 'ended',
            ended_at   = NOW(),
            updated_at = NOW()
      WHERE status     = 'pending'
        AND created_at < NOW() - ($1 || ' minutes')::interval
      RETURNING id, rtc_room_name`,
    [PENDING_TTL_MIN],
  );
  const staleEnded = stalePending.rowCount ?? 0;
  if (staleEnded > 0) {
    log.info({ count: staleEnded, ttlMin: PENDING_TTL_MIN }, "cleanup: closed stale pending sessions");
  }

  // ── 2. Orphan active sessions ──────────────────────────────────────────────
  // These are marked active (room_started arrived) but room_finished never came.
  // This happens when the server crashes or the Docker container is restarted.
  const orphanActive = await db.query<{ id: string; rtc_room_name: string }>(
    `UPDATE sessions
        SET status     = 'ended',
            ended_at   = NOW(),
            updated_at = NOW()
      WHERE status     = 'active'
        AND updated_at < NOW() - ($1 || ' minutes')::interval
      RETURNING id, rtc_room_name`,
    [ACTIVE_TTL_MIN],
  );
  const orphanClosed = orphanActive.rowCount ?? 0;
  if (orphanClosed > 0) {
    log.warn({ count: orphanClosed, ttlMin: ACTIVE_TTL_MIN }, "cleanup: closed orphan active sessions");
  }

  // ── 3. Force-close open participant_sessions for ended sessions ────────────
  // participant_left webhooks can be lost if the media server crashes mid-room.
  const closedPs = await db.query(
    `UPDATE participant_sessions ps
        SET left_at       = s.ended_at,
            duration_secs = EXTRACT(EPOCH FROM (s.ended_at - ps.joined_at))::int
       FROM sessions s
      WHERE ps.session_id = s.id
        AND ps.left_at    IS NULL
        AND s.status      = 'ended'
        AND s.ended_at    IS NOT NULL`,
  );
  const psClosed = closedPs.rowCount ?? 0;
  if (psClosed > 0) {
    log.info({ count: psClosed }, "cleanup: force-closed open participant_sessions");
  }

  const durationMs = Date.now() - start;

  // Record the run for observability
  await db.query(
    `INSERT INTO cleanup_runs (stale_ended, orphan_closed, ps_closed, duration_ms)
     VALUES ($1, $2, $3, $4)`,
    [staleEnded, orphanClosed, psClosed, durationMs],
  );

  return { staleEnded, orphanClosed, psClosed, durationMs };
}
