// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

export async function analyticsRoutes(app: FastifyInstance): Promise<void> {
  // Session counts bucketed by day or hour over a rolling window.
  app.get("/analytics/sessions", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          days:        { type: "integer", minimum: 1, maximum: 90, default: 7 },
          granularity: { type: "string",  enum: ["hour", "day"],   default: "day" },
        },
      },
    },
  }, async (request) => {
    const { days = 7, granularity = "day" } = request.query as {
      days?: number; granularity?: "hour" | "day";
    };

    // Buckets: total sessions created, ended, and active per time slot.
    const buckets = await app.db.query<{
      bucket: Date;
      total:  number;
      ended:  number;
      active: number;
    }>(
      `SELECT
         date_trunc($1, created_at AT TIME ZONE 'UTC') AS bucket,
         COUNT(*)::int                                  AS total,
         COUNT(*) FILTER (WHERE status = 'ended')::int AS ended,
         COUNT(*) FILTER (WHERE status = 'active')::int AS active
       FROM sessions
       WHERE created_at >= NOW() - ($2 || ' days')::interval
       GROUP BY 1
       ORDER BY 1 ASC`,
      [granularity, days],
    );

    // Per-type breakdown for the same window.
    const byType = await app.db.query<{ room_type: string; n: number }>(
      `SELECT room_type, COUNT(*)::int AS n
       FROM sessions
       WHERE created_at >= NOW() - ($1 || ' days')::interval
       GROUP BY room_type
       ORDER BY n DESC`,
      [days],
    );

    // Peak concurrent — approximate from overlapping active sessions.
    const peak = await app.db.query<{ peak: number }>(
      `WITH ranges AS (
         SELECT started_at, COALESCE(ended_at, NOW()) AS ended_at
         FROM sessions
         WHERE started_at IS NOT NULL
           AND created_at >= NOW() - ($1 || ' days')::interval
       ),
       events AS (
         SELECT started_at AS ts, 1  AS delta FROM ranges
         UNION ALL
         SELECT ended_at,         -1 AS delta FROM ranges
       ),
       running AS (
         SELECT ts, SUM(delta) OVER (ORDER BY ts ROWS UNBOUNDED PRECEDING) AS concurrent
         FROM events
       )
       SELECT COALESCE(MAX(concurrent), 0)::int AS peak FROM running`,
      [days],
    );

    // Summary totals for the window.
    const summary = await app.db.query<{
      total: number; ended: number; active: number; avg_duration_seconds: number | null;
    }>(
      `SELECT
         COUNT(*)::int                                               AS total,
         COUNT(*) FILTER (WHERE status = 'ended')::int              AS ended,
         COUNT(*) FILTER (WHERE status = 'active')::int             AS active,
         AVG(EXTRACT(EPOCH FROM (COALESCE(ended_at, NOW()) - started_at)))
           FILTER (WHERE started_at IS NOT NULL)                    AS avg_duration_seconds
       FROM sessions
       WHERE created_at >= NOW() - ($1 || ' days')::interval`,
      [days],
    );

    const s = summary.rows[0] ?? { total: 0, ended: 0, active: 0, avg_duration_seconds: null };

    return {
      period_days:  days,
      granularity,
      summary: {
        total:               s.total,
        ended:               s.ended,
        active:              s.active,
        peak_concurrent:     peak.rows[0]?.peak ?? 0,
        avg_duration_seconds: s.avg_duration_seconds
          ? Math.round(Number(s.avg_duration_seconds))
          : null,
      },
      by_type:  byType.rows,
      buckets:  buckets.rows.map(r => ({
        bucket: r.bucket,
        total:  r.total,
        ended:  r.ended,
        active: r.active,
      })),
    };
  });

  // Per-app session breakdown for a rolling window.
  app.get("/analytics/apps", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          days:  { type: "integer", minimum: 1, maximum: 90, default: 7 },
          limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
        },
      },
    },
  }, async (request) => {
    const { days = 7, limit = 10 } = request.query as { days?: number; limit?: number };

    const rows = await app.db.query<{
      app_id: string; app_name: string;
      total: number; active: number; ended: number;
    }>(
      `SELECT s.app_id, a.name AS app_name,
              COUNT(*)::int                                   AS total,
              COUNT(*) FILTER (WHERE s.status = 'active')::int AS active,
              COUNT(*) FILTER (WHERE s.status = 'ended')::int  AS ended
       FROM sessions s
       JOIN applications a ON a.id = s.app_id
       WHERE s.created_at >= NOW() - ($1 || ' days')::interval
       GROUP BY s.app_id, a.name
       ORDER BY total DESC
       LIMIT $2`,
      [days, limit],
    );

    return { period_days: days, apps: rows.rows };
  });
}
