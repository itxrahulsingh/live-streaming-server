// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { createHmac } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

export async function nodesAdminRoutes(app: FastifyInstance): Promise<void> {
  // List all nodes with full health state
  app.get("/nodes", {
    preHandler: requireAdmin,
  }, async () => {
    const result = await app.db.query(
      `SELECT node_id, node_type, region, host, health_url,
              status, consecutive_failures,
              last_heartbeat_at, last_check_at, last_check_error,
              metrics, created_at, updated_at,
              (last_heartbeat_at > NOW() - INTERVAL '60 seconds') AS heartbeat_ok
       FROM media_nodes
       ORDER BY region, node_type, node_id`,
    );

    const nodes = result.rows as Array<Record<string, unknown>>;
    const healthy     = nodes.filter(n => n["status"] === "healthy").length;
    const degraded    = nodes.filter(n => n["status"] === "degraded").length;
    const unreachable = nodes.filter(n => n["status"] === "unreachable").length;

    return { nodes, summary: { total: nodes.length, healthy, degraded, unreachable } };
  });

  // Single node detail with health history
  app.get("/nodes/:nodeId", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["nodeId"], properties: { nodeId: { type: "string" } } },
      querystring: { type: "object", properties: { history_limit: { type: "integer", minimum: 1, maximum: 500, default: 50 } } },
    },
  }, async (request, reply) => {
    const { nodeId } = request.params as { nodeId: string };
    const { history_limit = 50 } = request.query as { history_limit?: number };

    const [nodeRes, histRes] = await Promise.all([
      app.db.query(
        `SELECT node_id, node_type, region, host, health_url,
                status, consecutive_failures,
                last_heartbeat_at, last_check_at, last_check_error,
                metrics, created_at, updated_at,
                (last_heartbeat_at > NOW() - INTERVAL '60 seconds') AS heartbeat_ok
         FROM media_nodes WHERE node_id = $1`,
        [nodeId],
      ),
      app.db.query(
        `SELECT checked_at, ok, latency_ms, error
         FROM node_health_history
         WHERE node_id = $1
         ORDER BY checked_at DESC LIMIT $2`,
        [nodeId, history_limit],
      ),
    ]);

    if (nodeRes.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Node not found" } });
    }

    // Uptime % over last 50 checks
    const checks = histRes.rows as { ok: boolean; latency_ms: number | null }[];
    const uptimePct = checks.length > 0
      ? Math.round((checks.filter(c => c.ok).length / checks.length) * 100)
      : null;
    const avgLatency = checks.filter(c => c.ok && c.latency_ms != null).length > 0
      ? Math.round(checks.filter(c => c.ok && c.latency_ms != null).reduce((s, c) => s + (c.latency_ms ?? 0), 0) / checks.filter(c => c.ok).length)
      : null;

    return {
      node: nodeRes.rows[0],
      history: histRes.rows,
      stats: { uptime_pct: uptimePct, avg_latency_ms: avgLatency, checks_sampled: checks.length },
    };
  });

  // Manual status override — lets an admin force a node to a specific status
  app.patch("/nodes/:nodeId", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["nodeId"], properties: { nodeId: { type: "string" } } },
      body: {
        type: "object",
        additionalProperties: false,
        properties: {
          status:     { type: "string", enum: ["healthy", "degraded", "unreachable", "unknown"] },
          health_url: { type: ["string", "null"] },
        },
      },
    },
  }, async (request, reply) => {
    const { nodeId } = request.params as { nodeId: string };
    const body = request.body as { status?: string; health_url?: string | null };

    const fields: string[] = ["updated_at = NOW()"];
    const params: unknown[] = [];

    if (body.status !== undefined) { params.push(body.status); fields.push(`status = $${params.length}`); }
    if (body.health_url !== undefined) { params.push(body.health_url); fields.push(`health_url = $${params.length}`); }

    if (fields.length === 1) {
      return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });
    }

    params.push(nodeId);
    const result = await app.db.query(
      `UPDATE media_nodes SET ${fields.join(", ")} WHERE node_id = $${params.length} RETURNING node_id`,
      params,
    );

    if ((result.rowCount ?? 0) === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Node not found" } });
    }

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'node.update', 'media_node', $2)`,
      [admin.sub, nodeId],
    );

    return reply.send({ ok: true });
  });

  // Delete a stale / deregistered node
  app.delete("/nodes/:nodeId", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["nodeId"], properties: { nodeId: { type: "string" } } },
    },
  }, async (request, reply) => {
    const { nodeId } = request.params as { nodeId: string };
    const result = await app.db.query("DELETE FROM media_nodes WHERE node_id = $1 RETURNING node_id", [nodeId]);
    if ((result.rowCount ?? 0) === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Node not found" } });
    }
    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'node.delete', 'media_node', $2)`,
      [admin.sub, nodeId],
    );
    return reply.send({ ok: true });
  });

  // TURN credential endpoint — returns short-lived HMAC credentials for browser ICE tests
  app.get("/nodes/turn-credentials", { preHandler: requireAdmin }, async (request, reply) => {
    const turnSecret = process.env["TURN_SECRET"];
    const turnHost   = process.env["TURN_HOST"] ?? request.hostname ?? "localhost";
    const turnPort   = Number(process.env["TURN_PORT"] ?? "3478");
    const turnsPort  = Number(process.env["TURNS_PORT"] ?? "443");

    if (!turnSecret) {
      return reply.code(503).send({ error: { code: "NOT_CONFIGURED", message: "TURN_SECRET is not set" } });
    }

    // Coturn time-limited credential: username = "<expiry_unix_ts>:<identity>", password = HMAC-SHA256
    const ttl = 3600; // 1 hour
    const expiry = Math.floor(Date.now() / 1000) + ttl;
    const username = `${expiry}:kliff-admin`;
    const password = createHmac("sha256", turnSecret).update(username).digest("base64");

    return {
      username,
      password,
      ttl,
      expires_at: new Date(expiry * 1000).toISOString(),
      uris: [
        `stun:${turnHost}:${turnPort}`,
        `turn:${turnHost}:${turnPort}?transport=udp`,
        `turn:${turnHost}:${turnPort}?transport=tcp`,
        `turns:${turnHost}:${turnsPort}?transport=tcp`,
      ],
    };
  });
}
