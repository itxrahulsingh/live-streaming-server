// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

export async function statsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/stats", { preHandler: requireAdmin }, async () => {
    const [active, today, apps, webhooks, byType, byStatus] = await Promise.all([
      app.db.query("SELECT COUNT(*)::int AS n FROM sessions WHERE status = 'active'"),
      app.db.query("SELECT COUNT(*)::int AS n FROM sessions WHERE created_at >= CURRENT_DATE"),
      app.db.query("SELECT COUNT(*)::int AS n FROM applications WHERE status = 'active'"),
      app.db.query("SELECT COUNT(*)::int AS n FROM webhook_events WHERE processed_at IS NULL"),
      app.db.query(`SELECT room_type, COUNT(*)::int AS n FROM sessions
                    WHERE created_at >= CURRENT_DATE GROUP BY room_type ORDER BY n DESC`),
      app.db.query(`SELECT status, COUNT(*)::int AS n FROM sessions GROUP BY status`),
    ]);

    return {
      active_sessions:   (active.rows[0] as { n: number }).n,
      sessions_today:    (today.rows[0]  as { n: number }).n,
      active_apps:       (apps.rows[0]   as { n: number }).n,
      pending_webhooks:  (webhooks.rows[0] as { n: number }).n,
      sessions_by_type:  byType.rows,
      sessions_by_status: byStatus.rows,
    };
  });
}
