// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";
import { getAppUsage, getAppUsageBuckets, getPlatformUsage } from "../../db/repositories/usage.js";
import { getRateLimitStatus, resetRateLimits, DEFAULT_RATE_LIMITS } from "../../services/app-rate-limiter.js";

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

  // Per-app rate limit status
  app.get("/apps/:id/rate-limits", {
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
    const status = await getRateLimitStatus(app.redis, id, DEFAULT_RATE_LIMITS);
    return {
      redis_available: app.redis !== null,
      limits: DEFAULT_RATE_LIMITS,
      current: status,
    };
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
    await resetRateLimits(app.redis, id, DEFAULT_RATE_LIMITS);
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
