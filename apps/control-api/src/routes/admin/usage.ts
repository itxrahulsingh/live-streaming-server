// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";
import { getAppUsage, getAppUsageBuckets, getPlatformUsage } from "../../db/repositories/usage.js";
import { getRateLimitStatus, resetRateLimits, getAppRateLimits, DEFAULT_RATE_LIMITS } from "../../services/app-rate-limiter.js";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

export async function usageRoutes(app: FastifyInstance): Promise<void> {
  // Platform-wide usage summary
  app.get("/usage", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: { days: { type: "integer", minimum: 1, maximum: 90, default: 30 } },
      },
    },
  }, async (request) => {
    const { days = 30 } = request.query as { days?: number };
    return getPlatformUsage(app.db, days);
  });

  // Per-app usage summary
  app.get("/apps/:id/usage", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["id"],
        properties: { id: { type: "string" } },
      },
      querystring: {
        type: "object",
        properties: {
          days:        { type: "integer", minimum: 1, maximum: 90, default: 30 },
          granularity: { type: "string", enum: ["hour", "day"], default: "day" },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { days = 30, granularity = "day" } = request.query as { days?: number; granularity?: string };

    const check = await app.db.query("SELECT id FROM applications WHERE id = $1", [id]);
    if (check.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    const [summary, buckets] = await Promise.all([
      getAppUsage(app.db, id, days),
      getAppUsageBuckets(app.db, id, days, granularity as "hour" | "day"),
    ]);

    return { period_days: days, granularity, summary, buckets };
  });

  // Per-app rate limit status (shows effective limits including any overrides)
  app.get("/apps/:id/rate-limits", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const check = await app.db.query(
      `SELECT id, rate_limit_sessions_max, rate_limit_sessions_window,
              rate_limit_tokens_max, rate_limit_tokens_window
       FROM applications WHERE id = $1`,
      [id],
    );
    if (check.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }
    const r = check.rows[0] as {
      rate_limit_sessions_max: number | null; rate_limit_sessions_window: number | null;
      rate_limit_tokens_max: number | null;   rate_limit_tokens_window: number | null;
    };
    const effectiveLimits = await getAppRateLimits(app.db, id);
    const status = await getRateLimitStatus(app.redis, id, effectiveLimits);
    return {
      redis_available: app.redis !== null,
      platform_defaults: DEFAULT_RATE_LIMITS,
      overrides: {
        sessions: r.rate_limit_sessions_max !== null ? {
          max: r.rate_limit_sessions_max, windowSecs: r.rate_limit_sessions_window,
        } : null,
        tokens: r.rate_limit_tokens_max !== null ? {
          max: r.rate_limit_tokens_max, windowSecs: r.rate_limit_tokens_window,
        } : null,
      },
      effective: effectiveLimits,
      current: status,
    };
  });

  // Set per-app rate limit overrides (null a field to revert to platform default)
  app.put("/apps/:id/rate-limits", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
      body: {
        type: "object",
        properties: {
          sessions_max:    { type: ["integer", "null"], minimum: 1 },
          sessions_window: { type: ["integer", "null"], minimum: 10 },
          tokens_max:      { type: ["integer", "null"], minimum: 1 },
          tokens_window:   { type: ["integer", "null"], minimum: 10 },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as {
      sessions_max?: number | null; sessions_window?: number | null;
      tokens_max?: number | null;   tokens_window?: number | null;
    };

    const check = await app.db.query("SELECT id FROM applications WHERE id = $1", [id]);
    if (check.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    await app.db.query(
      `UPDATE applications SET
         rate_limit_sessions_max    = COALESCE($1, rate_limit_sessions_max),
         rate_limit_sessions_window = COALESCE($2, rate_limit_sessions_window),
         rate_limit_tokens_max      = COALESCE($3, rate_limit_tokens_max),
         rate_limit_tokens_window   = COALESCE($4, rate_limit_tokens_window),
         updated_at = NOW()
       WHERE id = $5`,
      [
        body.sessions_max    !== undefined ? body.sessions_max    : undefined,
        body.sessions_window !== undefined ? body.sessions_window : undefined,
        body.tokens_max      !== undefined ? body.tokens_max      : undefined,
        body.tokens_window   !== undefined ? body.tokens_window   : undefined,
        id,
      ],
    );

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'app.rate_limits.update', 'application', $2)`,
      [admin.sub, id],
    );

    const effective = await getAppRateLimits(app.db, id);
    return reply.send({ ok: true, effective });
  });

  // Reset rate limit counters for an app (e.g. after a misconfiguration)
  app.delete("/apps/:id/rate-limits", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const check = await app.db.query("SELECT id FROM applications WHERE id = $1", [id]);
    if (check.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }
    const effectiveLimits = await getAppRateLimits(app.db, id);
    await resetRateLimits(app.redis, id, effectiveLimits);
    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'app.rate_limits.reset', 'application', $2)`,
      [admin.sub, id],
    );
    return reply.send({ ok: true });
  });

  // Per-app participant session list (raw data)
  app.get("/apps/:id/usage/participants", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["id"],
        properties: { id: { type: "string" } },
      },
      querystring: {
        type: "object",
        properties: {
          limit:      { type: "integer", minimum: 1, maximum: 100, default: 50 },
          offset:     { type: "integer", minimum: 0, default: 0 },
          session_id: { type: "string" },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { limit = 50, offset = 0, session_id } = request.query as { limit?: number; offset?: number; session_id?: string };

    const check = await app.db.query("SELECT id FROM applications WHERE id = $1", [id]);
    if (check.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    const filters: string[] = ["ps.app_id = $3"];
    const params: unknown[] = [limit, offset, id];
    if (session_id) { params.push(session_id); filters.push(`ps.session_id = $${params.length}`); }

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT ps.id, ps.session_id, ps.identity, ps.role, ps.is_publisher,
                ps.joined_at, ps.left_at, ps.duration_secs,
                s.external_room_id, s.room_type
         FROM participant_sessions ps
         JOIN sessions s ON s.id = ps.session_id
         WHERE ${filters.join(" AND ")}
         ORDER BY ps.joined_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM participant_sessions ps WHERE ${filters.map((f, i) => f.replace(/\$\d+/, `$${i + 1}`)).join(" AND ")}`,
        params.slice(2),
      ),
    ]);

    return { items: rows.rows, total: (count.rows[0] as { total: number }).total };
  });
}
