// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Admin routes for subscription plans, app subscriptions, and billing usage.

import type { FastifyInstance } from "fastify";
import { requireAdmin } from "./middleware.js";

export async function subscriptionAdminRoutes(app: FastifyInstance): Promise<void> {

  // ── Plans ──────────────────────────────────────────────────────────────────

  app.get("/plans", { preHandler: requireAdmin }, async () => {
    const result = await app.db.query(
      `SELECT id, name, display_name, price_usd_month,
              max_sessions_per_month, max_participants_per_session,
              max_recording_minutes_per_month, max_apps,
              egress_enabled, hls_enabled, webhooks_enabled, screen_share_enabled,
              overage_price_per_minute, sort_order, is_public, created_at, updated_at
       FROM subscription_plans
       ORDER BY sort_order, name`,
    );
    return { plans: result.rows };
  });

  app.get("/plans/:planId", {
    preHandler: requireAdmin,
    schema: { params: { type: "object", required: ["planId"], properties: { planId: { type: "string" } } } },
  }, async (request, reply) => {
    const { planId } = request.params as { planId: string };
    const result = await app.db.query(`SELECT * FROM subscription_plans WHERE id = $1`, [planId]);
    if (!result.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Plan not found" } });
    return result.rows[0];
  });

  app.post("/plans", {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: "object",
        required: ["name", "display_name", "price_usd_month"],
        properties: {
          name:                              { type: "string" },
          display_name:                      { type: "string" },
          price_usd_month:                   { type: "number", minimum: 0 },
          max_sessions_per_month:            { type: ["integer", "null"] },
          max_participants_per_session:      { type: ["integer", "null"] },
          max_recording_minutes_per_month:   { type: ["integer", "null"] },
          max_apps:                          { type: ["integer", "null"] },
          egress_enabled:                    { type: "boolean" },
          hls_enabled:                       { type: "boolean" },
          webhooks_enabled:                  { type: "boolean" },
          screen_share_enabled:              { type: "boolean" },
          overage_price_per_minute:          { type: ["number", "null"] },
          sort_order:                        { type: "integer" },
          is_public:                         { type: "boolean" },
        },
      },
    },
  }, async (request, reply) => {
    const b = request.body as Record<string, unknown>;
    const result = await app.db.query(
      `INSERT INTO subscription_plans
         (name, display_name, price_usd_month,
          max_sessions_per_month, max_participants_per_session,
          max_recording_minutes_per_month, max_apps,
          egress_enabled, hls_enabled, webhooks_enabled, screen_share_enabled,
          overage_price_per_minute, sort_order, is_public)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        b["name"], b["display_name"], b["price_usd_month"],
        b["max_sessions_per_month"] ?? null, b["max_participants_per_session"] ?? null,
        b["max_recording_minutes_per_month"] ?? null, b["max_apps"] ?? null,
        b["egress_enabled"] ?? false, b["hls_enabled"] ?? false,
        b["webhooks_enabled"] ?? true, b["screen_share_enabled"] ?? true,
        b["overage_price_per_minute"] ?? null,
        b["sort_order"] ?? 99, b["is_public"] ?? true,
      ],
    );
    return reply.code(201).send(result.rows[0]);
  });

  app.patch("/plans/:planId", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["planId"], properties: { planId: { type: "string" } } },
      body: { type: "object", additionalProperties: true },
    },
  }, async (request, reply) => {
    const { planId } = request.params as { planId: string };
    const b = request.body as Record<string, unknown>;

    const allowed = [
      "display_name","price_usd_month","max_sessions_per_month","max_participants_per_session",
      "max_recording_minutes_per_month","max_apps","egress_enabled","hls_enabled",
      "webhooks_enabled","screen_share_enabled","overage_price_per_minute","sort_order","is_public",
    ];
    const fields: string[] = ["updated_at = NOW()"];
    const vals: unknown[] = [];
    for (const key of allowed) {
      if (b[key] !== undefined) { vals.push(b[key]); fields.push(`${key} = $${vals.length}`); }
    }
    if (fields.length === 1) return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });
    vals.push(planId);
    const result = await app.db.query(
      `UPDATE subscription_plans SET ${fields.join(", ")} WHERE id = $${vals.length} RETURNING *`,
      vals,
    );
    if (!result.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Plan not found" } });
    return result.rows[0];
  });

  // ── App subscriptions ──────────────────────────────────────────────────────

  // List all subscriptions (across all apps)
  app.get("/subscriptions", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          limit:  { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset: { type: "integer", minimum: 0, default: 0 },
          status: { type: "string" },
          q:      { type: "string" },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0, status, q } = request.query as { limit?: number; offset?: number; status?: string; q?: string };
    const filters: string[] = [];
    const countParams: unknown[] = [];
    if (status) { countParams.push(status); filters.push(`sub.status = $${countParams.length}`); }
    if (q?.trim()) { countParams.push(`%${q.trim().toLowerCase()}%`); filters.push(`(LOWER(a.name) LIKE $${countParams.length} OR LOWER(p.name) LIKE $${countParams.length} OR LOWER(p.display_name) LIKE $${countParams.length})`); }
    const whereClause = filters.length ? "AND " + filters.join(" AND ") : "";

    const listParams: unknown[] = [limit, offset, ...countParams];
    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT sub.id, sub.app_id, a.name AS app_name, sub.plan_id, p.name AS plan_name,
                p.display_name AS plan_display_name, p.price_usd_month,
                sub.status, sub.trial_ends_at,
                sub.current_period_start, sub.current_period_end,
                sub.cancelled_at, sub.notes, sub.created_at, sub.updated_at
         FROM app_subscriptions sub
         JOIN applications a ON a.id = sub.app_id
         JOIN subscription_plans p ON p.id = sub.plan_id
         WHERE 1=1 ${whereClause}
         ORDER BY sub.created_at DESC LIMIT $1 OFFSET $2`,
        listParams,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total
         FROM app_subscriptions sub
         JOIN applications a ON a.id = sub.app_id
         JOIN subscription_plans p ON p.id = sub.plan_id
         WHERE 1=1 ${whereClause}`,
        countParams,
      ),
    ]);
    return { items: rows.rows, total: (count.rows[0] as { total: number }).total };
  });

  // Get single app subscription (by app id)
  app.get("/apps/:appId/subscription", {
    preHandler: requireAdmin,
    schema: { params: { type: "object", required: ["appId"], properties: { appId: { type: "string" } } } },
  }, async (request, reply) => {
    const { appId } = request.params as { appId: string };
    const result = await app.db.query(
      `SELECT sub.*, p.name AS plan_name, p.display_name AS plan_display_name,
              p.price_usd_month, p.max_sessions_per_month, p.max_participants_per_session,
              p.max_recording_minutes_per_month, p.egress_enabled, p.hls_enabled
       FROM app_subscriptions sub
       JOIN subscription_plans p ON p.id = sub.plan_id
       WHERE sub.app_id = $1 AND sub.status IN ('active','trial')
       LIMIT 1`,
      [appId],
    );
    if (!result.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "No active subscription for this app" } });
    return result.rows[0];
  });

  // Assign / change plan for an app
  app.post("/apps/:appId/subscription", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["appId"], properties: { appId: { type: "string" } } },
      body: {
        type: "object",
        required: ["plan_id"],
        properties: {
          plan_id: { type: "string" },
          status:  { type: "string", enum: ["active", "trial"] },
          trial_ends_at: { type: ["string", "null"] },
          notes:   { type: "string" },
        },
      },
    },
  }, async (request, reply) => {
    const { appId } = request.params as { appId: string };
    const b = request.body as { plan_id: string; status?: string; trial_ends_at?: string | null; notes?: string };

    const appRow = await app.db.query("SELECT id FROM applications WHERE id = $1", [appId]);
    if (!appRow.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "App not found" } });

    const planRow = await app.db.query("SELECT id FROM subscription_plans WHERE id = $1", [b.plan_id]);
    if (!planRow.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Plan not found" } });

    // Cancel any existing active subscription
    await app.db.query(
      `UPDATE app_subscriptions SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW()
       WHERE app_id = $1 AND status IN ('active','trial')`,
      [appId],
    );

    const result = await app.db.query(
      `INSERT INTO app_subscriptions
         (app_id, plan_id, status, trial_ends_at, notes,
          current_period_start, current_period_end)
       VALUES ($1, $2, $3, $4, $5,
               date_trunc('month', NOW()),
               date_trunc('month', NOW()) + INTERVAL '1 month')
       RETURNING *`,
      [appId, b.plan_id, b.status ?? "active", b.trial_ends_at ?? null, b.notes ?? null],
    );

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id, metadata)
       VALUES ('admin', $1, 'subscription.assign', 'application', $2, $3)`,
      [admin.sub, appId, JSON.stringify({ plan_id: b.plan_id, status: b.status ?? "active" })],
    );

    return reply.code(201).send(result.rows[0]);
  });

  // Update subscription status (cancel, reactivate, change notes)
  app.patch("/apps/:appId/subscription", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["appId"], properties: { appId: { type: "string" } } },
      body: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["active", "trial", "past_due", "cancelled"] },
          notes:  { type: "string" },
        },
      },
    },
  }, async (request, reply) => {
    const { appId } = request.params as { appId: string };
    const b = request.body as { status?: string; notes?: string };

    const fields: string[] = ["updated_at = NOW()"];
    const vals: unknown[] = [];
    if (b.status !== undefined) {
      vals.push(b.status); fields.push(`status = $${vals.length}`);
      if (b.status === "cancelled") { fields.push("cancelled_at = NOW()"); }
    }
    if (b.notes !== undefined) { vals.push(b.notes); fields.push(`notes = $${vals.length}`); }
    if (fields.length === 1) return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });

    vals.push(appId);
    const result = await app.db.query(
      `UPDATE app_subscriptions SET ${fields.join(", ")}
       WHERE app_id = $${vals.length} AND status NOT IN ('cancelled')
       RETURNING *`,
      vals,
    );
    if (!result.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "No active subscription found" } });
    return result.rows[0];
  });

  // ── Platform-wide billing overview
  app.get("/billing/overview", { preHandler: requireAdmin }, async (request) => {
    const { year_month = new Date().toISOString().slice(0, 7) } = request.query as { year_month?: string };

    const [planCounts, topUsage, revenue] = await Promise.all([
      app.db.query(
        `SELECT p.name, p.display_name, p.price_usd_month,
                COUNT(sub.id)::int AS subscriber_count
         FROM subscription_plans p
         LEFT JOIN app_subscriptions sub ON sub.plan_id = p.id AND sub.status IN ('active','trial')
         GROUP BY p.id
         ORDER BY p.sort_order`,
      ),
      app.db.query(
        `SELECT a.name AS app_name, u.app_id,
                u.sessions_count, u.participant_minutes, u.recording_minutes, u.overage_amount_usd
         FROM usage_monthly u
         JOIN applications a ON a.id = u.app_id
         WHERE u.year_month = $1
         ORDER BY u.participant_minutes DESC
         LIMIT 10`,
        [year_month],
      ),
      app.db.query(
        `SELECT SUM(p.price_usd_month)::numeric AS mrr,
                COUNT(sub.id)::int AS active_subscriptions
         FROM app_subscriptions sub
         JOIN subscription_plans p ON p.id = sub.plan_id
         WHERE sub.status IN ('active','trial')`,
      ),
    ]);

    return {
      year_month,
      plans:                planCounts.rows,
      mrr:                  (revenue.rows[0] as { mrr: string | null }).mrr ?? "0",
      active_subscriptions: (revenue.rows[0] as { active_subscriptions: number }).active_subscriptions,
      top_usage_this_month: topUsage.rows,
    };
  });
}
