// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { loadConfig } from "../../config.js";

export async function nodeRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  app.post("/internal/nodes/heartbeat", {
    schema: {
      body: {
        type: "object",
        required: ["node_id", "node_type", "region"],
        additionalProperties: false,
        properties: {
          node_id: { type: "string", minLength: 1, maxLength: 128 },
          node_type: { type: "string", enum: ["media", "relay", "turn"] },
          region: { type: "string", minLength: 1, maxLength: 64 },
          host: { type: "string" },
          metrics: { type: "object" },
        },
      },
    },
  }, async (request, reply) => {
    const authHeader = request.headers["authorization"];
    const nodeSecret = config.nodeAgentSecret;

    if (!nodeSecret) {
      return reply.code(503).send({ error: { code: "NOT_CONFIGURED", message: "Node agent secret not configured" } });
    }

    if (!authHeader?.startsWith("Bearer ")) {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Missing credential" } });
    }

    const provided = Buffer.from(authHeader.slice(7));
    const expected = Buffer.from(nodeSecret);
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid credential" } });
    }

    const body = request.body as {
      node_id: string;
      node_type: string;
      region: string;
      host?: string;
      metrics?: Record<string, unknown>;
    };

    await app.db.query(
      `INSERT INTO media_nodes (node_id, node_type, region, host, last_heartbeat_at, metrics, status, consecutive_failures, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), $5, 'healthy', 0, NOW())
       ON CONFLICT (node_id) DO UPDATE SET
         node_type             = EXCLUDED.node_type,
         region                = EXCLUDED.region,
         host                  = EXCLUDED.host,
         last_heartbeat_at     = NOW(),
         metrics               = EXCLUDED.metrics,
         status                = CASE WHEN media_nodes.status = 'unreachable' THEN 'healthy' ELSE media_nodes.status END,
         consecutive_failures  = 0,
         updated_at            = NOW()`,
      [body.node_id, body.node_type, body.region, body.host ?? null, JSON.stringify(body.metrics ?? {})],
    );

    return reply.send({ ok: true });
  });

  app.get("/internal/nodes", async (request, reply) => {
    const authHeader = request.headers["authorization"];
    const nodeSecret = config.nodeAgentSecret;

    if (!nodeSecret || !authHeader?.startsWith("Bearer ")) {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Missing credential" } });
    }

    const provided = Buffer.from(authHeader.slice(7));
    const expected = Buffer.from(nodeSecret);
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid credential" } });
    }

    // Nodes are considered stale if no heartbeat in the last 60 seconds.
    const result = await app.db.query(
      `SELECT node_id, node_type, region, host, last_heartbeat_at, metrics,
              (last_heartbeat_at > NOW() - INTERVAL '60 seconds') AS healthy
       FROM media_nodes
       ORDER BY region, node_type, node_id`,
    );

    return { nodes: result.rows };
  });
}
