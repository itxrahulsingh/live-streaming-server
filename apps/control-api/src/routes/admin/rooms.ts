// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";
import { RoomServiceClient } from "livekit-server-sdk";
import { loadConfig } from "../../config.js";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

export async function roomsRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  app.get("/rooms", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset: { type: "integer", minimum: 0, default: 0 },
          status: { type: "string" },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0, status } = request.query as {
      limit?: number; offset?: number; status?: string;
    };

    const statusFilter = status ? "AND s.status = $3" : "";
    const params: (number | string)[] = [limit, offset];
    if (status) params.push(status);

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT s.id, s.app_id, a.name AS app_name, s.external_room_id, s.room_type,
                s.livekit_room_name, s.status, s.host_user_id, s.max_participants,
                s.started_at, s.ended_at, s.created_at
         FROM sessions s
         JOIN applications a ON a.id = s.app_id
         WHERE 1=1 ${statusFilter}
         ORDER BY s.created_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM sessions s WHERE 1=1 ${status ? "AND s.status = $1" : ""}`,
        status ? [status] : [],
      ),
    ]);

    return {
      items: rows.rows,
      total: (count.rows[0] as { total: number }).total,
    };
  });

  app.get("/rooms/:sessionId", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["sessionId"],
        properties: { sessionId: { type: "string" } },
      },
    },
  }, async (request, reply) => {
    const { sessionId } = request.params as { sessionId: string };

    const result = await app.db.query(
      `SELECT s.*, a.name AS app_name
       FROM sessions s JOIN applications a ON a.id = s.app_id
       WHERE s.id = $1`,
      [sessionId],
    );

    if (result.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    return result.rows[0];
  });

  app.post("/rooms/:sessionId/terminate", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["sessionId"],
        properties: { sessionId: { type: "string" } },
      },
    },
  }, async (request, reply) => {
    const { sessionId } = request.params as { sessionId: string };

    const result = await app.db.query(
      `UPDATE sessions SET status = 'ended', ended_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND status NOT IN ('ended','error')
       RETURNING livekit_room_name`,
      [sessionId],
    );

    if ((result.rowCount ?? 0) === 0) {
      // Session may already be ended or not found — check which.
      const check = await app.db.query("SELECT id FROM sessions WHERE id = $1", [sessionId]);
      if (check.rows.length === 0) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
      }
      return reply.send({ ok: true });
    }

    const row = result.rows[0] as { livekit_room_name: string };

    if (config.livekitApiKey && config.livekitApiSecret) {
      try {
        const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
        await svc.deleteRoom(row.livekit_room_name);
      } catch (err) {
        request.log.warn({ err, sessionId }, "failed to delete LiveKit room; session marked ended");
      }
    }

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'room.terminate', 'session', $2)`,
      [admin.sub, sessionId],
    );

    return reply.send({ ok: true });
  });
}
