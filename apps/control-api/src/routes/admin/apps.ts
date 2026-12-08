// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { hashCredential } from "../../db/repositories/applications.js";
import { getAppFeatures, setAppFeatures, DEFAULT_FEATURES, type AppFeatures } from "../../db/repositories/features.js";
import { requireAdmin } from "./middleware.js";

export async function appsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/apps", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset: { type: "integer", minimum: 0, default: 0 },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0 } = request.query as { limit?: number; offset?: number };

    const ym = new Date().toISOString().slice(0, 7);
    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT a.id, a.name, a.credential_prefix, a.status, a.created_at, a.updated_at,
                p.name            AS plan_name,
                p.display_name    AS plan_display_name,
                p.max_sessions_per_month,
                p.price_usd_month,
                COALESCE(u.sessions_count, 0)      AS sessions_this_month,
                COALESCE(u.participant_minutes, 0)  AS participant_minutes_this_month
         FROM applications a
         LEFT JOIN app_subscriptions sub ON sub.app_id = a.id AND sub.status IN ('active','trial')
         LEFT JOIN subscription_plans p  ON p.id = sub.plan_id
         LEFT JOIN usage_monthly u       ON u.app_id = a.id AND u.year_month = $3
         ORDER BY a.created_at DESC LIMIT $1 OFFSET $2`,
        [limit, offset, ym],
      ),
      app.db.query("SELECT COUNT(*)::int AS total FROM applications"),
    ]);

    return {
      items: rows.rows,
      total: (count.rows[0] as { total: number }).total,
    };
  });

  app.post("/apps", {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: "object",
        required: ["name"],
        additionalProperties: false,
        properties: {
          name: { type: "string", minLength: 1, maxLength: 200 },
        },
      },
    },
  }, async (request, reply) => {
    const { name } = request.body as { name: string };

    const rawCredential = randomBytes(32).toString("base64url");
    const prefix = rawCredential.slice(0, 8);
    const salt = randomBytes(16).toString("hex");
    const credentialHash = await hashCredential(rawCredential, salt);

    const result = await app.db.query(
      `INSERT INTO applications (name, credential_hash, credential_prefix)
       VALUES ($1, $2, $3) RETURNING id, name, credential_prefix, status, created_at`,
      [name, credentialHash, prefix],
    );
    const row = result.rows[0] as { id: string; name: string; credential_prefix: string; status: string; created_at: Date };

    request.log.info({ appId: row.id }, "application created");

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'app.create', 'application', $2)`,
      [admin.sub, row.id],
    );

    return reply.code(201).send({
      id: row.id,
      name: row.name,
      credential: rawCredential,
      credential_prefix: row.credential_prefix,
      created_at: row.created_at,
    });
  });

  app.get("/apps/:id", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["id"],
        properties: { id: { type: "string" } },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const [app_, sessions] = await Promise.all([
      app.db.query(
        `SELECT id, name, credential_prefix, status, created_at, updated_at
         FROM applications WHERE id = $1`,
        [id],
      ),
      app.db.query(
        `SELECT
           COUNT(*)::int                                            AS total_sessions,
           COUNT(*) FILTER (WHERE status = 'active')::int          AS active_sessions,
           COUNT(*) FILTER (WHERE status = 'ended')::int           AS ended_sessions,
           COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS sessions_today,
           MAX(created_at)                                         AS last_session_at
         FROM sessions WHERE app_id = $1`,
        [id],
      ),
    ]);

    if (app_.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    const features = await getAppFeatures(app.db, id) ?? DEFAULT_FEATURES;
    return { ...app_.rows[0], stats: sessions.rows[0], features };
  });

  app.get("/apps/:id/sessions", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
      querystring: {
        type: "object",
        properties: {
          limit:     { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset:    { type: "integer", minimum: 0, default: 0 },
          status:    { type: "string" },
          room_type: { type: "string" },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { limit = 20, offset = 0, status, room_type } = request.query as {
      limit?: number; offset?: number; status?: string; room_type?: string;
    };

    const check = await app.db.query("SELECT id FROM applications WHERE id = $1", [id]);
    if (check.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    const filters: string[] = ["s.app_id = $3"];
    const params: unknown[] = [limit, offset, id];
    if (status)    { params.push(status);    filters.push(`s.status = $${params.length}`); }
    if (room_type) { params.push(room_type); filters.push(`s.room_type = $${params.length}`); }
    const where = filters.join(" AND ");
    const countParams = params.slice(2);
    const countFilters = filters.map((f, i) => f.replace(/\$\d+/, `$${i + 1}`));

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT s.id, s.external_room_id, s.room_type, s.rtc_room_name,
                s.status, s.host_user_id, s.max_participants,
                s.started_at, s.ended_at, s.created_at, s.updated_at
         FROM sessions s WHERE ${where}
         ORDER BY s.created_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM sessions s WHERE ${countFilters.join(" AND ")}`,
        countParams,
      ),
    ]);

    return { items: rows.rows, total: (count.rows[0] as { total: number }).total };
  });

  app.get("/apps/:id/analytics", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
      querystring: {
        type: "object",
        properties: {
          days:        { type: "integer", minimum: 1, maximum: 90, default: 7 },
          granularity: { type: "string", enum: ["hour", "day"], default: "day" },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { days = 7, granularity = "day" } = request.query as { days?: number; granularity?: string };

    const check = await app.db.query("SELECT id, name FROM applications WHERE id = $1", [id]);
    if (check.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    const [buckets, byType, summary, topRooms] = await Promise.all([
      app.db.query(
        `SELECT date_trunc($1, created_at AT TIME ZONE 'UTC') AS bucket,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'ended')::int AS ended,
                COUNT(*) FILTER (WHERE status = 'active')::int AS active
         FROM sessions
         WHERE app_id = $2 AND created_at >= NOW() - ($3 || ' days')::interval
         GROUP BY 1 ORDER BY 1 ASC`,
        [granularity, id, days],
      ),
      app.db.query(
        `SELECT room_type, COUNT(*)::int AS n
         FROM sessions
         WHERE app_id = $1 AND created_at >= NOW() - ($2 || ' days')::interval
         GROUP BY room_type ORDER BY n DESC`,
        [id, days],
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'ended')::int AS ended,
                COUNT(*) FILTER (WHERE status = 'active')::int AS active,
                AVG(EXTRACT(EPOCH FROM (COALESCE(ended_at, NOW()) - started_at)))
                  FILTER (WHERE started_at IS NOT NULL) AS avg_duration_seconds
         FROM sessions
         WHERE app_id = $1 AND created_at >= NOW() - ($2 || ' days')::interval`,
        [id, days],
      ),
      app.db.query(
        `SELECT external_room_id, room_type, status, created_at,
                EXTRACT(EPOCH FROM (COALESCE(ended_at, NOW()) - started_at)) AS duration_seconds
         FROM sessions
         WHERE app_id = $1 AND created_at >= NOW() - ($2 || ' days')::interval
         ORDER BY created_at DESC LIMIT 5`,
        [id, days],
      ),
    ]);

    const s = summary.rows[0] as { total: number; ended: number; active: number; avg_duration_seconds: string | null };
    return {
      period_days: days, granularity,
      summary: {
        total: s.total, ended: s.ended, active: s.active,
        avg_duration_seconds: s.avg_duration_seconds ? Math.round(Number(s.avg_duration_seconds)) : null,
      },
      by_type:   byType.rows,
      buckets:   buckets.rows,
      top_rooms: topRooms.rows,
    };
  });

  app.get("/apps/:id/features", {
    preHandler: requireAdmin,
    schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const features = await getAppFeatures(app.db, id);
    if (!features) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    return features;
  });

  app.patch("/apps/:id/features", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
      body: {
        type: "object",
        additionalProperties: false,
        properties: {
          egress_enabled:       { type: "boolean" },
          allowed_room_types:   { type: "array", items: { type: "string", enum: ["one_to_one","group_call","voice_room","pk_battle","broadcast"] }, minItems: 1 },
          max_participants:     { type: ["integer","null"], minimum: 2 },
          token_ttl_max:        { type: "integer", minimum: 60, maximum: 86400 },
          webhooks_enabled:     { type: "boolean" },
          screen_share_enabled: { type: "boolean" },
          recording_enabled:    { type: "boolean" },
          hls_enabled:          { type: "boolean" },
          auto_record:          { type: "boolean" },
          max_sessions_per_day: { type: ["integer","null"], minimum: 1 },
          max_minutes_per_month:{ type: ["integer","null"], minimum: 1 },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Partial<AppFeatures>;

    const updated = await setAppFeatures(app.db, id, body);
    if (!updated) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'app.features.update', 'application', $2)`,
      [admin.sub, id],
    );

    return updated;
  });

  app.post("/apps/:id/revoke", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const result = await app.db.query(
      `UPDATE applications SET status = 'revoked', updated_at = NOW()
       WHERE id = $1 RETURNING id`,
      [id],
    );

    if ((result.rowCount ?? 0) === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'app.revoke', 'application', $2)`,
      [admin.sub, id],
    );

    return reply.send({ ok: true });
  });
}
