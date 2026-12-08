// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { Pool } from "pg";

export type UsageSummary = {
  total_participant_sessions: number;
  publisher_minutes: number;
  viewer_minutes: number;
  total_minutes: number;
  peak_concurrent: number | null;
};

export type UsageBucket = {
  bucket: string;
  publisher_minutes: number;
  viewer_minutes: number;
  total_sessions: number;
};

export type ParticipantSessionRow = {
  id: string;
  session_id: string;
  identity: string;
  role: string;
  joined_at: string;
  left_at: string | null;
  duration_secs: number | null;
  is_publisher: boolean;
};

export async function recordParticipantJoin(
  db: Pool,
  opts: { sessionId: string; appId: string; identity: string; role: string; isPublisher: boolean },
): Promise<void> {
  await db.query(
    `INSERT INTO participant_sessions (session_id, app_id, identity, role, is_publisher)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (session_id, identity) WHERE left_at IS NULL DO NOTHING`,
    [opts.sessionId, opts.appId, opts.identity, opts.role, opts.isPublisher],
  );
}

export async function recordParticipantLeave(
  db: Pool,
  opts: { sessionId: string; identity: string },
): Promise<{ durationSecs: number } | null> {
  const result = await db.query<{ duration_secs: number }>(
    `UPDATE participant_sessions
     SET left_at = NOW(),
         duration_secs = EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER
     WHERE session_id = $1 AND identity = $2 AND left_at IS NULL
     RETURNING duration_secs`,
    [opts.sessionId, opts.identity],
  );
  const row = result.rows[0];
  return row ? { durationSecs: row.duration_secs } : null;
}

export async function getAppUsage(
  db: Pool,
  appId: string,
  days: number,
): Promise<UsageSummary> {
  const result = await db.query(
    `SELECT
       COUNT(*)::int AS total_participant_sessions,
       CEIL(SUM(COALESCE(duration_secs, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)) FILTER (WHERE is_publisher)  / 60.0)::int AS publisher_minutes,
       CEIL(SUM(COALESCE(duration_secs, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)) FILTER (WHERE NOT is_publisher) / 60.0)::int AS viewer_minutes,
       CEIL(SUM(COALESCE(duration_secs, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)) / 60.0)::int AS total_minutes
     FROM participant_sessions
     WHERE app_id = $1 AND joined_at >= NOW() - ($2 || ' days')::interval`,
    [appId, days],
  );
  const row = result.rows[0] as {
    total_participant_sessions: number;
    publisher_minutes: number | null;
    viewer_minutes: number | null;
    total_minutes: number | null;
  };
  return {
    total_participant_sessions: row.total_participant_sessions ?? 0,
    publisher_minutes: row.publisher_minutes ?? 0,
    viewer_minutes: row.viewer_minutes ?? 0,
    total_minutes: row.total_minutes ?? 0,
    peak_concurrent: null, // computed separately if needed
  };
}

export async function getAppUsageBuckets(
  db: Pool,
  appId: string,
  days: number,
  granularity: "hour" | "day",
): Promise<UsageBucket[]> {
  const result = await db.query(
    `SELECT
       date_trunc($1, joined_at AT TIME ZONE 'UTC') AS bucket,
       CEIL(SUM(COALESCE(duration_secs, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)) FILTER (WHERE is_publisher)  / 60.0)::int AS publisher_minutes,
       CEIL(SUM(COALESCE(duration_secs, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)) FILTER (WHERE NOT is_publisher) / 60.0)::int AS viewer_minutes,
       COUNT(DISTINCT session_id)::int AS total_sessions
     FROM participant_sessions
     WHERE app_id = $2 AND joined_at >= NOW() - ($3 || ' days')::interval
     GROUP BY 1 ORDER BY 1 ASC`,
    [granularity, appId, days],
  );
  return result.rows as UsageBucket[];
}

export async function getPlatformUsage(
  db: Pool,
  days: number,
): Promise<UsageSummary & { by_app: { app_id: string; app_name: string; publisher_minutes: number; viewer_minutes: number }[] }> {
  const [summary, byApp] = await Promise.all([
    db.query(
      `SELECT
         COUNT(*)::int AS total_participant_sessions,
         CEIL(SUM(COALESCE(duration_secs, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)) FILTER (WHERE is_publisher)  / 60.0)::int AS publisher_minutes,
         CEIL(SUM(COALESCE(duration_secs, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)) FILTER (WHERE NOT is_publisher) / 60.0)::int AS viewer_minutes,
         CEIL(SUM(COALESCE(duration_secs, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)) / 60.0)::int AS total_minutes
       FROM participant_sessions
       WHERE joined_at >= NOW() - ($1 || ' days')::interval`,
      [days],
    ),
    db.query(
      `SELECT ps.app_id::text,
              a.name AS app_name,
              CEIL(SUM(COALESCE(ps.duration_secs, EXTRACT(EPOCH FROM (NOW() - ps.joined_at))::INTEGER)) FILTER (WHERE ps.is_publisher)  / 60.0)::int AS publisher_minutes,
              CEIL(SUM(COALESCE(ps.duration_secs, EXTRACT(EPOCH FROM (NOW() - ps.joined_at))::INTEGER)) FILTER (WHERE NOT ps.is_publisher) / 60.0)::int AS viewer_minutes
       FROM participant_sessions ps
       JOIN applications a ON a.id = ps.app_id
       WHERE ps.joined_at >= NOW() - ($1 || ' days')::interval
       GROUP BY ps.app_id, a.name
       ORDER BY SUM(COALESCE(ps.duration_secs, EXTRACT(EPOCH FROM (NOW() - ps.joined_at))::INTEGER)) DESC NULLS LAST
       LIMIT 20`,
      [days],
    ),
  ]);

  const row = summary.rows[0] as {
    total_participant_sessions: number;
    publisher_minutes: number | null;
    viewer_minutes: number | null;
    total_minutes: number | null;
  };

  return {
    total_participant_sessions: row.total_participant_sessions ?? 0,
    publisher_minutes: row.publisher_minutes ?? 0,
    viewer_minutes: row.viewer_minutes ?? 0,
    total_minutes: row.total_minutes ?? 0,
    peak_concurrent: null,
    by_app: byApp.rows as { app_id: string; app_name: string; publisher_minutes: number; viewer_minutes: number }[],
  };
}
