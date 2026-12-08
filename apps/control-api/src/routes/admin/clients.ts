// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Admin routes for client management — invite, view, suspend, assign plan.

import type { FastifyInstance } from "fastify";
import { requireAdmin } from "./middleware.js";
import { createInvite, listClients, findClientById } from "../../db/repositories/clients.js";

export async function clientAdminRoutes(app: FastifyInstance): Promise<void> {
  // GET /admin/clients
  app.get("/clients", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          limit:  { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset: { type: "integer", minimum: 0, default: 0 },
          q:      { type: "string" },
          status: { type: "string" },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0, q, status } = request.query as { limit?: number; offset?: number; q?: string; status?: string };
    return listClients(app.db, { limit, offset, ...(q ? { q } : {}), ...(status ? { status } : {}) });
  });

  // GET /admin/clients/:id
  app.get("/clients/:id", {
    preHandler: requireAdmin,
    schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const ym = new Date().toISOString().slice(0, 7);

    const [client, apps, usage, sub] = await Promise.all([
      findClientById(app.db, id),
      app.db.query(
        `SELECT a.id, a.name, a.credential_prefix, a.status, a.created_at,
                COALESCE(u.sessions_count, 0)::int     AS sessions_this_month,
                COALESCE(u.participant_minutes, 0)::int AS participant_minutes_this_month
         FROM applications a
         LEFT JOIN usage_monthly u ON u.app_id = a.id AND u.year_month = $2
         WHERE a.client_id = $1 AND a.status != 'revoked'
         ORDER BY a.created_at DESC`,
        [id, ym],
      ),
      app.db.query(
        `SELECT year_month,
                COALESCE(SUM(sessions_count), 0)::int      AS sessions_count,
                COALESCE(SUM(participant_minutes), 0)::int  AS participant_minutes,
                COALESCE(SUM(recording_minutes), 0)::int    AS recording_minutes
         FROM usage_monthly u
         JOIN applications a ON a.id = u.app_id
         WHERE a.client_id = $1
         GROUP BY year_month ORDER BY year_month DESC LIMIT 6`,
        [id],
      ),
      app.db.query(
        `SELECT sub.status, sub.current_period_end,
                p.name AS plan_name, p.display_name AS plan_display_name, p.price_usd_month,
                p.max_apps, p.max_sessions_per_month
         FROM app_subscriptions sub
         JOIN subscription_plans p ON p.id = sub.plan_id
         WHERE sub.client_id = $1 AND sub.status IN ('active','trial') LIMIT 1`,
        [id],
      ),
    ]);

    if (!client) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Client not found" } });

    // Build invite URL if still pending
    const inviteUrl = client.inviteToken && client.inviteExpiresAt && client.inviteExpiresAt > new Date()
      ? `${process.env["APP_URL"] ?? "http://localhost:3000"}/portal/invite/${client.inviteToken}`
      : undefined;

    return {
      client: {
        ...client,
        invite_token: undefined, // never expose the raw token
      },
      invite_url: inviteUrl,
      apps: apps.rows,
      usage: usage.rows,
      subscription: sub.rows[0] ?? null,
    };
  });

  // POST /admin/clients — invite a new client
  app.post("/clients", {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: "object",
        required: ["email", "name"],
        additionalProperties: false,
        properties: {
          email:   { type: "string", format: "email" },
          name:    { type: "string", minLength: 1, maxLength: 200 },
          company: { type: "string", maxLength: 200 },
          plan_id: { type: "string" },
        },
      },
    },
  }, async (request, reply) => {
    const b = request.body as { email: string; name: string; company?: string; plan_id?: string };
    const admin = request.adminUser!;

    // Check email not already taken
    const existing = await app.db.query("SELECT id FROM clients WHERE email = $1", [b.email]);
    if (existing.rows.length) {
      return reply.code(409).send({ error: { code: "CONFLICT", message: "A client with this email already exists" } });
    }

    const client = await createInvite(app.db, { email: b.email, name: b.name, ...(b.company ? { company: b.company } : {}) });

    // If plan provided, create subscription immediately
    if (b.plan_id) {
      await app.db.query(
        `INSERT INTO app_subscriptions (client_id, plan_id, status, current_period_start, current_period_end)
         VALUES ($1, $2, 'active', date_trunc('month', NOW()), date_trunc('month', NOW()) + INTERVAL '1 month')`,
        [client.id, b.plan_id],
      );
    }

    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id, metadata)
       VALUES ('admin', $1, 'client.invite', 'client', $2, $3)`,
      [admin.sub, client.id, JSON.stringify({ email: b.email, name: b.name })],
    );

    // Return invite link in response (in production this would be emailed)
    const inviteUrl = `${process.env["PORTAL_BASE_URL"] ?? "http://localhost:3000"}/portal/invite/${client.inviteToken}`;
    return reply.code(201).send({ ...client, invite_url: inviteUrl });
  });

  // PATCH /admin/clients/:id — update status or company
  app.patch("/clients/:id", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
      body: {
        type: "object",
        additionalProperties: false,
        properties: {
          status:  { type: "string", enum: ["active", "suspended"] },
          name:    { type: "string", minLength: 1, maxLength: 200 },
          company: { type: "string", maxLength: 200 },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const b = request.body as { status?: string; name?: string; company?: string };

    const fields: string[] = ["updated_at = NOW()"];
    const vals: unknown[]  = [];
    if (b.status  !== undefined) { vals.push(b.status);  fields.push(`status = $${vals.length}`); }
    if (b.name    !== undefined) { vals.push(b.name);    fields.push(`name = $${vals.length}`); }
    if (b.company !== undefined) { vals.push(b.company); fields.push(`company = $${vals.length}`); }
    if (fields.length === 1) return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });

    vals.push(id);
    const r = await app.db.query(
      `UPDATE clients SET ${fields.join(", ")} WHERE id = $${vals.length} RETURNING *`,
      vals,
    );
    if (!r.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Client not found" } });
    return r.rows[0];
  });

  // POST /admin/clients/:id/resend-invite — regenerate invite token
  app.post("/clients/:id/resend-invite", {
    preHandler: requireAdmin,
    schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { randomBytes } = await import("node:crypto");
    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const r = await app.db.query(
      `UPDATE clients SET invite_token = $1, invite_expires_at = $2, status = 'invited', updated_at = NOW()
       WHERE id = $3 AND status IN ('invited','active') RETURNING id, email, name`,
      [token, expires, id],
    );
    if (!r.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Client not found" } });
    const inviteUrl = `${process.env["PORTAL_BASE_URL"] ?? "http://localhost:3000"}/portal/invite/${token}`;
    return reply.send({ ...r.rows[0], invite_url: inviteUrl });
  });

  // POST /admin/clients/:id/subscription — assign/change plan
  app.post("/clients/:id/subscription", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
      body: {
        type: "object", required: ["plan_id"],
        additionalProperties: false,
        properties: {
          plan_id: { type: "string" },
          status:  { type: "string", enum: ["active", "trial"] },
          notes:   { type: "string" },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const b = request.body as { plan_id: string; status?: string; notes?: string };

    const [clientRow, planRow] = await Promise.all([
      app.db.query("SELECT id FROM clients WHERE id = $1", [id]),
      app.db.query("SELECT id FROM subscription_plans WHERE id = $1", [b.plan_id]),
    ]);
    if (!clientRow.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Client not found" } });
    if (!planRow.rows.length)   return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Plan not found" } });

    // Cancel existing active subscription
    await app.db.query(
      `UPDATE app_subscriptions SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW()
       WHERE client_id = $1 AND status IN ('active','trial')`,
      [id],
    );

    const r = await app.db.query(
      `INSERT INTO app_subscriptions (client_id, plan_id, status, notes, current_period_start, current_period_end)
       VALUES ($1, $2, $3, $4, date_trunc('month', NOW()), date_trunc('month', NOW()) + INTERVAL '1 month')
       RETURNING *`,
      [id, b.plan_id, b.status ?? "active", b.notes ?? null],
    );
    return reply.code(201).send(r.rows[0]);
  });
}
