// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  await request.server.verifyAdmin(request);
}

export async function auditRoutes(app: FastifyInstance): Promise<void> {
  app.get("/audit", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset: { type: "integer", minimum: 0, default: 0 },
          actor_id: { type: "string" },
          action: { type: "string" },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0, actor_id, action } = request.query as {
      limit?: number; offset?: number; actor_id?: string; action?: string;
    };

    const filterParams: string[] = [];
    const conditions: string[] = [];

    if (actor_id) {
      filterParams.push(actor_id);
      conditions.push(`actor_id = $${filterParams.length}`);
    }
    if (action) {
      filterParams.push(action);
      conditions.push(`action = $${filterParams.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limitIdx = filterParams.length + 1;
    const offsetIdx = filterParams.length + 2;

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT id, actor_type, actor_id, action, resource_type, resource_id, metadata, created_at
         FROM audit_events ${where}
         ORDER BY created_at DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...filterParams, limit, offset],
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM audit_events ${where}`,
        filterParams,
      ),
    ]);

    return {
      items: rows.rows,
      total: (count.rows[0] as { total: number }).total,
    };
  });
}
