// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Admin CRUD for per-app outbound webhook endpoints.

import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

type EndpointBody = {
  url:         string;
  description?: string;
  events?:     string[];  // null/omit = all events
  status?:     "active" | "disabled";
};

export async function appWebhookRoutes(app: FastifyInstance): Promise<void> {
  // List endpoints for an app
  app.get("/apps/:appId/webhooks", { preHandler: requireAdmin }, async (request, reply) => {
    const { appId } = request.params as { appId: string };

    // Verify app exists
    const appRow = await app.db.query("SELECT id FROM applications WHERE id = $1", [appId]);
    if (!appRow.rows.length) return reply.code(404).send({ error: "app_not_found" });

    const rows = await app.db.query(
      `SELECT id, url, description, events, status,
              last_success_at, last_failure_at, last_error, consecutive_failures,
              created_at, updated_at
       FROM app_webhook_endpoints
       WHERE app_id = $1
       ORDER BY created_at DESC`,
      [appId],
    );
    return { endpoints: rows.rows };
  });

  // Create endpoint
  app.post("/apps/:appId/webhooks", {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: "object",
        required: ["url"],
        properties: {
          url:         { type: "string", format: "uri", maxLength: 2048 },
          description: { type: "string", maxLength: 255 },
          events:      { type: "array", items: { type: "string" }, nullable: true },
          status:      { type: "string", enum: ["active", "disabled"] },
        },
      },
    },
  }, async (request, reply) => {
    const { appId } = request.params as { appId: string };
    const body = request.body as EndpointBody;

    const appRow = await app.db.query("SELECT id FROM applications WHERE id = $1", [appId]);
    if (!appRow.rows.length) return reply.code(404).send({ error: "app_not_found" });

    // Generate a random signing secret for this endpoint.
    const secret = randomBytes(32).toString("hex");

    const result = await app.db.query(
      `INSERT INTO app_webhook_endpoints (app_id, url, secret, description, events, status)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, url, description, events, status, created_at`,
      [appId, body.url, secret, body.description ?? null, body.events ?? null, body.status ?? "active"],
    );

    // Return the secret once — not stored in plaintext after this in future (hashed).
    return reply.code(201).send({ ...result.rows[0], secret });
  });

  // Get single endpoint
  app.get("/apps/:appId/webhooks/:endpointId", { preHandler: requireAdmin }, async (request, reply) => {
    const { appId, endpointId } = request.params as { appId: string; endpointId: string };

    const row = await app.db.query(
      `SELECT id, url, description, events, status,
              last_success_at, last_failure_at, last_error, consecutive_failures,
              created_at, updated_at
       FROM app_webhook_endpoints
       WHERE id = $1 AND app_id = $2`,
      [endpointId, appId],
    );
    if (!row.rows.length) return reply.code(404).send({ error: "endpoint_not_found" });
    return row.rows[0];
  });

  // Update endpoint (url, description, events, status)
  app.put("/apps/:appId/webhooks/:endpointId", {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: "object",
        properties: {
          url:         { type: "string", format: "uri", maxLength: 2048 },
          description: { type: "string", maxLength: 255 },
          events:      { type: "array", items: { type: "string" }, nullable: true },
          status:      { type: "string", enum: ["active", "disabled"] },
        },
      },
    },
  }, async (request, reply) => {
    const { appId, endpointId } = request.params as { appId: string; endpointId: string };
    const body = request.body as Partial<EndpointBody>;

    const existing = await app.db.query(
      "SELECT id FROM app_webhook_endpoints WHERE id = $1 AND app_id = $2",
      [endpointId, appId],
    );
    if (!existing.rows.length) return reply.code(404).send({ error: "endpoint_not_found" });

    const setParts: string[] = [];
    const vals: unknown[] = [];
    let idx = 1;

    if (body.url !== undefined)         { setParts.push(`url = $${idx++}`);         vals.push(body.url); }
    if (body.description !== undefined) { setParts.push(`description = $${idx++}`); vals.push(body.description); }
    if (body.events !== undefined)      { setParts.push(`events = $${idx++}`);      vals.push(body.events); }
    if (body.status !== undefined)      { setParts.push(`status = $${idx++}`);      vals.push(body.status); }

    if (!setParts.length) return reply.code(400).send({ error: "no_fields_to_update" });
    setParts.push(`updated_at = NOW()`);

    vals.push(endpointId);
    const result = await app.db.query(
      `UPDATE app_webhook_endpoints SET ${setParts.join(", ")}
       WHERE id = $${idx}
       RETURNING id, url, description, events, status, updated_at`,
      vals,
    );
    return result.rows[0];
  });

  // Rotate signing secret
  app.post("/apps/:appId/webhooks/:endpointId/rotate-secret", { preHandler: requireAdmin }, async (request, reply) => {
    const { appId, endpointId } = request.params as { appId: string; endpointId: string };

    const existing = await app.db.query(
      "SELECT id FROM app_webhook_endpoints WHERE id = $1 AND app_id = $2",
      [endpointId, appId],
    );
    if (!existing.rows.length) return reply.code(404).send({ error: "endpoint_not_found" });

    const secret = randomBytes(32).toString("hex");
    await app.db.query(
      "UPDATE app_webhook_endpoints SET secret = $1, updated_at = NOW() WHERE id = $2",
      [secret, endpointId],
    );
    return { secret };
  });

  // Delete endpoint
  app.delete("/apps/:appId/webhooks/:endpointId", { preHandler: requireAdmin }, async (request, reply) => {
    const { appId, endpointId } = request.params as { appId: string; endpointId: string };

    const result = await app.db.query(
      "DELETE FROM app_webhook_endpoints WHERE id = $1 AND app_id = $2 RETURNING id",
      [endpointId, appId],
    );
    if (!result.rows.length) return reply.code(404).send({ error: "endpoint_not_found" });
    return reply.code(204).send();
  });

  // List recent deliveries for an endpoint
  app.get("/apps/:appId/webhooks/:endpointId/deliveries", { preHandler: requireAdmin }, async (request, reply) => {
    const { appId, endpointId } = request.params as { appId: string; endpointId: string };
    const { limit = 50 } = request.query as { limit?: number };

    const existing = await app.db.query(
      "SELECT id FROM app_webhook_endpoints WHERE id = $1 AND app_id = $2",
      [endpointId, appId],
    );
    if (!existing.rows.length) return reply.code(404).send({ error: "endpoint_not_found" });

    const rows = await app.db.query(
      `SELECT id, event_type, session_id, attempt, status_code, success, error, duration_ms, delivered_at
       FROM outbound_webhook_deliveries
       WHERE endpoint_id = $1
       ORDER BY delivered_at DESC
       LIMIT $2`,
      [endpointId, Math.min(Number(limit), 200)],
    );
    return { deliveries: rows.rows };
  });
}
