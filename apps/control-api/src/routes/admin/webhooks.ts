// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";
import { reconcileWebhookEvents } from "../../services/webhook-processor.js";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  await request.server.verifyAdmin(request);
}

export async function webhooksRoutes(app: FastifyInstance): Promise<void> {
  // List webhook events (with optional processed/pending/failed filter)
  app.get("/webhooks", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          limit:     { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset:    { type: "integer", minimum: 0, default: 0 },
          processed: { type: "boolean" },
          failed:    { type: "boolean" },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0, processed, failed } = request.query as {
      limit?: number; offset?: number; processed?: boolean; failed?: boolean;
    };

    const conditions: string[] = ["1=1"];
    const params: (number | boolean)[] = [limit, offset];

    if (failed === true) {
      conditions.push("failed_at IS NOT NULL");
    } else if (processed === true) {
      conditions.push("processed_at IS NOT NULL");
    } else if (processed === false) {
      conditions.push("processed_at IS NULL AND failed_at IS NULL");
    }

    const where = conditions.join(" AND ");

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT id, event_id, event_type, room_name, processed_at, failed_at, retry_count, last_error, created_at
         FROM webhook_events WHERE ${where}
         ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM webhook_events WHERE ${where}`,
        [],
      ),
    ]);

    return {
      items: rows.rows,
      total: (count.rows[0] as { total: number }).total,
    };
  });

  // Queue health summary — counts by state
  app.get("/webhooks/queue-status", { preHandler: requireAdmin }, async () => {
    const result = await app.db.query(`
      SELECT
        COUNT(*) FILTER (WHERE processed_at IS NOT NULL)::int                         AS processed,
        COUNT(*) FILTER (WHERE processed_at IS NULL AND failed_at IS NULL)::int        AS pending,
        COUNT(*) FILTER (WHERE failed_at IS NOT NULL)::int                             AS dead_lettered,
        COUNT(*) FILTER (WHERE processed_at IS NULL AND failed_at IS NULL
                           AND created_at < NOW() - INTERVAL '10 minutes')::int        AS stalled,
        COUNT(*)::int                                                                   AS total
      FROM webhook_events
      WHERE created_at > NOW() - INTERVAL '24 hours'
    `);
    return result.rows[0];
  });

  // Re-queue a dead-lettered event (reset retry_count and failed_at)
  app.post("/webhooks/:id/requeue", { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await app.db.query(
      `UPDATE webhook_events
       SET retry_count = 0, failed_at = NULL, last_error = NULL
       WHERE id = $1 AND failed_at IS NOT NULL
       RETURNING id`,
      [id],
    );
    if ((result.rowCount ?? 0) === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Event not found or not dead-lettered" } });
    }
    return { ok: true };
  });

  // Manual reconcile trigger
  app.post("/webhooks/reconcile", { preHandler: requireAdmin }, async (request) => {
    const counts = await reconcileWebhookEvents(request.server.db, request.log);
    return counts;
  });
}
