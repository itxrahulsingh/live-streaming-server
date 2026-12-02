// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

export async function nodesAdminRoutes(app: FastifyInstance): Promise<void> {
  app.get("/nodes", {
    preHandler: requireAdmin,
  }, async () => {
    const result = await app.db.query(
      `SELECT node_id, node_type, region, host, last_heartbeat_at, metrics,
              (last_heartbeat_at > NOW() - INTERVAL '60 seconds') AS healthy
       FROM media_nodes
       ORDER BY region, node_type, node_id`,
    );
    return { nodes: result.rows };
  });
}
