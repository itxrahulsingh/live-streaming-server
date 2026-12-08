// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Client portal — usage, subscription, and account info routes.

import type { FastifyInstance } from "fastify";
import { requireClient } from "./middleware.js";

export async function clientAccountRoutes(app: FastifyInstance): Promise<void> {
  // GET /portal/usage — usage this month + history (last 6 months)
  app.get("/usage", { preHandler: requireClient }, async (request) => {
    const clientId = request.clientUser!.sub;
    const ym = new Date().toISOString().slice(0, 7);

    const [current, history, plan] = await Promise.all([
      // Current month: aggregate across all client apps
      app.db.query(
        `SELECT COALESCE(SUM(u.sessions_count), 0)::int      AS sessions_count,
                COALESCE(SUM(u.participant_minutes), 0)::int  AS participant_minutes,
                COALESCE(SUM(u.recording_minutes), 0)::int    AS recording_minutes,
                COALESCE(SUM(u.peak_concurrent), 0)::int      AS peak_concurrent,
                COALESCE(SUM(u.overage_amount_usd), 0)::numeric AS overage_amount_usd
         FROM usage_monthly u
         JOIN applications a ON a.id = u.app_id
         WHERE a.client_id = $1 AND u.year_month = $2`,
        [clientId, ym],
      ),
      // Last 6 months breakdown
      app.db.query(
        `SELECT u.year_month,
                COALESCE(SUM(u.sessions_count), 0)::int     AS sessions_count,
                COALESCE(SUM(u.participant_minutes), 0)::int AS participant_minutes,
                COALESCE(SUM(u.recording_minutes), 0)::int   AS recording_minutes
         FROM usage_monthly u
         JOIN applications a ON a.id = u.app_id
         WHERE a.client_id = $1 AND u.year_month >= TO_CHAR(NOW() - INTERVAL '5 months', 'YYYY-MM')
         GROUP BY u.year_month ORDER BY u.year_month`,
        [clientId],
      ),
      // Plan limits
      app.db.query(
        `SELECT p.max_sessions_per_month, p.max_participants_per_session,
                p.max_recording_minutes_per_month, p.egress_enabled, p.hls_enabled,
                p.display_name AS plan_display_name, p.name AS plan_name
         FROM app_subscriptions sub
         JOIN subscription_plans p ON p.id = sub.plan_id
         WHERE sub.client_id = $1 AND sub.status IN ('active','trial') LIMIT 1`,
        [clientId],
      ),
    ]);

    return {
      year_month:  ym,
      current:     current.rows[0] ?? { sessions_count: 0, participant_minutes: 0, recording_minutes: 0, peak_concurrent: 0, overage_amount_usd: "0" },
      history:     history.rows,
      plan_limits: plan.rows[0] ?? null,
    };
  });

  // GET /portal/subscription — plan info
  app.get("/subscription", { preHandler: requireClient }, async (request, reply) => {
    const clientId = request.clientUser!.sub;
    const r = await app.db.query(
      `SELECT sub.id, sub.status, sub.trial_ends_at, sub.current_period_start, sub.current_period_end,
              sub.cancelled_at, sub.notes,
              p.id AS plan_id, p.name AS plan_name, p.display_name AS plan_display_name,
              p.price_usd_month, p.max_sessions_per_month, p.max_participants_per_session,
              p.max_recording_minutes_per_month, p.max_apps,
              p.egress_enabled, p.hls_enabled, p.webhooks_enabled, p.screen_share_enabled
       FROM app_subscriptions sub
       JOIN subscription_plans p ON p.id = sub.plan_id
       WHERE sub.client_id = $1 AND sub.status IN ('active','trial')
       LIMIT 1`,
      [clientId],
    );
    if (!r.rows.length) return reply.send({ subscription: null });
    return reply.send({ subscription: r.rows[0] });
  });

  // GET /portal/account — client profile
  app.get("/account", { preHandler: requireClient }, async (request) => {
    const clientId = request.clientUser!.sub;
    const r = await app.db.query(
      "SELECT id, email, name, company, status, last_login_at, created_at FROM clients WHERE id = $1",
      [clientId],
    );
    return r.rows[0] ?? {};
  });

  // PATCH /portal/account — update name / company
  app.patch("/account", {
    preHandler: requireClient,
    schema: {
      body: {
        type: "object",
        additionalProperties: false,
        properties: {
          name:    { type: "string", minLength: 1, maxLength: 200 },
          company: { type: "string", maxLength: 200 },
        },
      },
    },
  }, async (request, reply) => {
    const clientId = request.clientUser!.sub;
    const b = request.body as { name?: string; company?: string };
    const fields: string[] = ["updated_at = NOW()"];
    const vals: unknown[]  = [];
    if (b.name    !== undefined) { vals.push(b.name);    fields.push(`name = $${vals.length}`); }
    if (b.company !== undefined) { vals.push(b.company); fields.push(`company = $${vals.length}`); }
    if (fields.length === 1) return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });
    vals.push(clientId);
    const r = await app.db.query(
      `UPDATE clients SET ${fields.join(", ")} WHERE id = $${vals.length} RETURNING id, name, company, email`,
      vals,
    );
    return r.rows[0];
  });
}
