// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  await request.server.verifyAdmin(request);
}

export async function webhooksRoutes(app: FastifyInstance): Promise<void> {
  app.get("/webhooks", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset: { type: "integer", minimum: 0, default: 0 },
          processed: { type: "boolean" },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0, processed } = request.query as {
      limit?: number; offset?: number; processed?: boolean;
    };

    let filter = "";
    const params: (number | boolean)[] = [limit, offset];

    if (processed === true) {
      filter = "AND processed_at IS NOT NULL";
    } else if (processed === false) {
      filter = "AND processed_at IS NULL";
    }

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT id, event_id, event_type, room_name, processed_at, created_at
         FROM webhook_events WHERE 1=1 ${filter}
         ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM webhook_events WHERE 1=1 ${filter}`,
        [],
      ),
    ]);

    return {
      items: rows.rows,
      total: (count.rows[0] as { total: number }).total,
    };
  });
}
