// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Client portal — app management scoped to the authenticated client.

import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { hashCredential } from "../../db/repositories/applications.js";
import { requireClient } from "./middleware.js";

export async function clientAppsRoutes(app: FastifyInstance): Promise<void> {
  // GET /portal/apps — list client's own apps
  app.get("/apps", { preHandler: requireClient }, async (request) => {
    const clientId = request.clientUser!.sub;
    const ym = new Date().toISOString().slice(0, 7);
    const r = await app.db.query(
      `SELECT a.id, a.name, a.credential_prefix, a.status, a.created_at,
              COALESCE(u.sessions_count, 0)     AS sessions_this_month,
              COALESCE(u.participant_minutes, 0) AS participant_minutes_this_month,
              COALESCE(u.recording_minutes, 0)   AS recording_minutes_this_month
       FROM applications a
       LEFT JOIN usage_monthly u ON u.app_id = a.id AND u.year_month = $2
       WHERE a.client_id = $1 AND a.status != 'revoked'
       ORDER BY a.created_at DESC`,
      [clientId, ym],
    );
    // Also fetch client's plan limits for usage context
    const planRow = await app.db.query(
      `SELECT p.max_sessions_per_month, p.max_participants_per_session,
              p.max_recording_minutes_per_month, p.max_apps,
              p.egress_enabled, p.hls_enabled, p.display_name AS plan_display_name
       FROM app_subscriptions sub
       JOIN subscription_plans p ON p.id = sub.plan_id
       WHERE sub.client_id = $1 AND sub.status IN ('active','trial')
       LIMIT 1`,
      [clientId],
    );
    return { items: r.rows, plan: planRow.rows[0] ?? null };
  });

  // POST /portal/apps — create a new app (enforces max_apps plan limit)
  app.post("/apps", {
    preHandler: requireClient,
    schema: {
      body: {
        type: "object", required: ["name"], additionalProperties: false,
        properties: { name: { type: "string", minLength: 1, maxLength: 200 } },
      },
    },
  }, async (request, reply) => {
    const clientId = request.clientUser!.sub;
    const { name } = request.body as { name: string };

    // Enforce max_apps plan limit
    const planRow = await app.db.query(
      `SELECT p.max_apps FROM app_subscriptions sub
       JOIN subscription_plans p ON p.id = sub.plan_id
       WHERE sub.client_id = $1 AND sub.status IN ('active','trial') LIMIT 1`,
      [clientId],
    );
    const maxApps: number | null = (planRow.rows[0] as { max_apps: number | null } | undefined)?.max_apps ?? null;
    if (maxApps !== null) {
      const countRow = await app.db.query(
        "SELECT COUNT(*)::int AS n FROM applications WHERE client_id = $1 AND status != 'revoked'",
        [clientId],
      );
      const current = (countRow.rows[0] as { n: number }).n;
      if (current >= maxApps) {
        return reply.code(429).send({
          error: { code: "PLAN_LIMIT_EXCEEDED", message: `Your plan allows up to ${maxApps} app${maxApps !== 1 ? "s" : ""}. Upgrade to create more.` },
        });
      }
    }

    const apiKey    = randomBytes(16).toString("hex");
    const apiSecret = randomBytes(32).toString("hex");
    const prefix    = apiKey.slice(0, 8);
    const salt      = randomBytes(16).toString("hex");
    const secretHash = await hashCredential(apiSecret, salt);

    const r = await app.db.query(
      `INSERT INTO applications (name, credential_prefix, credential_hash, client_id)
       VALUES ($1, $2, $3, $4) RETURNING id, name, credential_prefix, status, created_at`,
      [name, prefix, secretHash, clientId],
    );

    return reply.code(201).send({
      ...r.rows[0],
      api_key:    apiKey,
      api_secret: apiSecret,
    });
  });

  // GET /portal/apps/:id — single app detail
  app.get("/apps/:id", {
    preHandler: requireClient,
    schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
  }, async (request, reply) => {
    const clientId = request.clientUser!.sub;
    const { id } = request.params as { id: string };
    const r = await app.db.query(
      `SELECT id, name, credential_prefix, status, features, created_at, updated_at
       FROM applications WHERE id = $1 AND client_id = $2 AND status != 'revoked'`,
      [id, clientId],
    );
    if (!r.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "App not found" } });
    return r.rows[0];
  });

  // PATCH /portal/apps/:id — rename
  app.patch("/apps/:id", {
    preHandler: requireClient,
    schema: {
      params: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
      body: { type: "object", properties: { name: { type: "string", minLength: 1, maxLength: 200 } } },
    },
  }, async (request, reply) => {
    const clientId = request.clientUser!.sub;
    const { id } = request.params as { id: string };
    const { name } = request.body as { name?: string };
    if (!name) return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });
    const r = await app.db.query(
      `UPDATE applications SET name = $1, updated_at = NOW()
       WHERE id = $2 AND client_id = $3 AND status != 'revoked' RETURNING id, name, updated_at`,
      [name, id, clientId],
    );
    if (!r.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "App not found" } });
    return r.rows[0];
  });

  // POST /portal/apps/:id/rotate-secret — regenerate API key+secret
  app.post("/apps/:id/rotate-secret", {
    preHandler: requireClient,
    schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
  }, async (request, reply) => {
    const clientId = request.clientUser!.sub;
    const { id } = request.params as { id: string };
    // Verify ownership
    const check = await app.db.query(
      "SELECT id FROM applications WHERE id = $1 AND client_id = $2 AND status != 'revoked'",
      [id, clientId],
    );
    if (!check.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "App not found" } });

    const apiKey    = randomBytes(16).toString("hex");
    const apiSecret = randomBytes(32).toString("hex");
    const prefix    = apiKey.slice(0, 8);
    const salt      = randomBytes(16).toString("hex");
    const secretHash = await hashCredential(apiSecret, salt);

    await app.db.query(
      "UPDATE applications SET credential_prefix = $1, credential_hash = $2, updated_at = NOW() WHERE id = $3",
      [prefix, secretHash, id],
    );
    return reply.send({ api_key: apiKey, api_secret: apiSecret });
  });

  // DELETE /portal/apps/:id — revoke app
  app.delete("/apps/:id", {
    preHandler: requireClient,
    schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
  }, async (request, reply) => {
    const clientId = request.clientUser!.sub;
    const { id } = request.params as { id: string };
    const r = await app.db.query(
      "UPDATE applications SET status = 'revoked', updated_at = NOW() WHERE id = $1 AND client_id = $2 AND status != 'revoked' RETURNING id",
      [id, clientId],
    );
    if (!r.rows.length) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "App not found" } });
    return reply.send({ ok: true });
  });
}
