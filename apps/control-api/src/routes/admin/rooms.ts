// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";
import { RoomServiceClient, TrackSource } from "livekit-server-sdk";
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
          limit:     { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset:    { type: "integer", minimum: 0, default: 0 },
          status:    { type: "string" },
          app_id:    { type: "string" },
          room_type: { type: "string" },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0, status, app_id, room_type } = request.query as {
      limit?: number; offset?: number; status?: string; app_id?: string; room_type?: string;
    };

    const filters: string[] = [];
    const params: (number | string)[] = [limit, offset];
    if (status)    { params.push(status);    filters.push(`s.status = $${params.length}`); }
    if (app_id)    { params.push(app_id);    filters.push(`s.app_id = $${params.length}`); }
    if (room_type) { params.push(room_type); filters.push(`s.room_type = $${params.length}`); }
    const where = filters.length ? "AND " + filters.join(" AND ") : "";

    const countParams = params.slice(2);
    const countFilters = filters.map((f, i) => f.replace(`$${i + 3}`, `$${i + 1}`));
    const countWhere = countFilters.length ? "AND " + countFilters.join(" AND ") : "";

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT s.id, s.app_id, a.name AS app_name, s.external_room_id, s.room_type,
                s.rtc_room_name, s.status, s.host_user_id, s.max_participants,
                s.idempotency_key, s.started_at, s.ended_at, s.created_at, s.updated_at
         FROM sessions s
         JOIN applications a ON a.id = s.app_id
         WHERE 1=1 ${where}
         ORDER BY s.created_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM sessions s WHERE 1=1 ${countWhere}`,
        countParams,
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
       RETURNING rtc_room_name`,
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

    const row = result.rows[0] as { rtc_room_name: string };

    if (config.livekitApiKey && config.livekitApiSecret) {
      try {
        const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
        await svc.deleteRoom(row.rtc_room_name);
      } catch (err) {
        request.log.warn({ err, sessionId }, "failed to delete media room; session marked ended");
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

  // ── Participant management ──────────────────────────────────────────────────

  app.get("/rooms/:sessionId/participants", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["sessionId"],
        properties: { sessionId: { type: "string" } },
      },
      querystring: {
        type: "object",
        properties: {
          limit:  { type: "integer", minimum: 1, maximum: 200, default: 50 },
          offset: { type: "integer", minimum: 0, default: 0 },
          search: { type: "string" },
          role:   { type: "string", enum: ["publisher", "viewer", "all"], default: "all" },
        },
      },
    },
  }, async (request, reply) => {
    const { sessionId } = request.params as { sessionId: string };
    const { limit = 50, offset = 0, search, role = "all" } = request.query as {
      limit?: number; offset?: number; search?: string; role?: string;
    };

    const result = await app.db.query(
      "SELECT rtc_room_name, status FROM sessions WHERE id = $1",
      [sessionId],
    );
    if (result.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    const row = result.rows[0] as { rtc_room_name: string; status: string };

    if (row.status === "ended" || row.status === "error") {
      return reply.send({ participants: [], total: 0, session_status: row.status });
    }

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.send({ participants: [], total: 0, error: "Media server not configured" });
    }

    try {
      const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
      const all = await svc.listParticipants(row.rtc_room_name);

      const mapped = all.map(p => ({
        identity:     p.identity,
        name:         p.name || null,
        state:        p.state,
        joined_at:    p.joinedAt ? new Date(Number(p.joinedAt) * 1000).toISOString() : null,
        is_publisher: p.tracks.some(t => !t.muted),
        track_count:  p.tracks.length,
        tracks: p.tracks.map(t => ({
          sid:    t.sid,
          source: TrackSource[t.source] ?? "UNKNOWN",
          muted:  t.muted,
          type:   t.type,
          name:   t.name ?? null,
        })),
        metadata: p.metadata || null,
        permissions: {
          can_publish:      p.permission?.canPublish ?? true,
          can_subscribe:    p.permission?.canSubscribe ?? true,
          can_publish_data: p.permission?.canPublishData ?? true,
        },
        audio_level: 0,
        is_speaking: false,
      }));

      // Filter
      let filtered = mapped;
      if (search) {
        const q = search.toLowerCase();
        filtered = filtered.filter(p =>
          p.identity.toLowerCase().includes(q) ||
          (p.name ?? "").toLowerCase().includes(q),
        );
      }
      if (role === "publisher") filtered = filtered.filter(p => p.is_publisher);
      if (role === "viewer")    filtered = filtered.filter(p => !p.is_publisher);

      // Sort: speaking first, then publishers, then by joined_at
      filtered.sort((a, b) => {
        if (a.is_speaking !== b.is_speaking) return a.is_speaking ? -1 : 1;
        if (a.is_publisher !== b.is_publisher) return a.is_publisher ? -1 : 1;
        return (a.joined_at ?? "").localeCompare(b.joined_at ?? "");
      });

      const total = filtered.length;
      const page  = filtered.slice(offset, offset + limit);

      return reply.send({
        participants: page,
        total,
        total_in_room: all.length,
        publishers:    all.filter(p => p.tracks.some(t => !t.muted)).length,
        viewers:       all.filter(p => !p.tracks.some(t => !t.muted)).length,
        session_status: row.status,
      });
    } catch (err) {
      request.log.warn({ err, sessionId }, "failed to list participants");
      return reply.code(502).send({ error: { code: "MEDIA_SERVER_ERROR", message: "Failed to fetch participants" } });
    }
  });

  app.post("/rooms/:sessionId/participants/:identity/mute", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["sessionId", "identity"],
        properties: {
          sessionId: { type: "string" },
          identity:  { type: "string" },
        },
      },
      body: {
        type: "object",
        properties: {
          muted:  { type: "boolean", default: true },
          tracks: { type: "array", items: { type: "string", enum: ["microphone", "camera", "screen_share"] } },
        },
      },
    },
  }, async (request, reply) => {
    const { sessionId, identity } = request.params as { sessionId: string; identity: string };
    const body = (request.body ?? {}) as { muted?: boolean; tracks?: string[] };
    const muted = body.muted ?? true;

    const result = await app.db.query(
      "SELECT rtc_room_name, status FROM sessions WHERE id = $1",
      [sessionId],
    );
    if (result.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    const row = result.rows[0] as { rtc_room_name: string; status: string };

    if (row.status === "ended" || row.status === "error") {
      return reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session has ended" } });
    }

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "MEDIA_SERVER_UNAVAILABLE", message: "Media server not configured" } });
    }

    try {
      const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
      const participant = await svc.getParticipant(row.rtc_room_name, identity);
      const targetTracks = body.tracks ?? ["microphone", "camera"];

      const muteOps = participant.tracks
        .filter(t => {
          const src = TrackSource[t.source]?.toLowerCase() ?? "";
          return targetTracks.some(tt => src.includes(tt.replace("_", "")));
        })
        .map(t => svc.mutePublishedTrack(row.rtc_room_name, identity, t.sid, muted));

      await Promise.all(muteOps);
    } catch (err) {
      request.log.warn({ err, sessionId, identity }, "failed to mute participant");
      return reply.code(502).send({ error: { code: "MEDIA_SERVER_ERROR", message: "Failed to mute participant" } });
    }

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, $2, 'participant', $3)`,
      [admin.sub, muted ? "participant.mute" : "participant.unmute", `${sessionId}/${identity}`],
    );

    return reply.send({ ok: true });
  });

  app.post("/rooms/:sessionId/participants/:identity/kick", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["sessionId", "identity"],
        properties: {
          sessionId: { type: "string" },
          identity:  { type: "string" },
        },
      },
    },
  }, async (request, reply) => {
    const { sessionId, identity } = request.params as { sessionId: string; identity: string };

    const result = await app.db.query(
      "SELECT rtc_room_name, status FROM sessions WHERE id = $1",
      [sessionId],
    );
    if (result.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    const row = result.rows[0] as { rtc_room_name: string; status: string };

    if (row.status === "ended" || row.status === "error") {
      return reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session has ended" } });
    }

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "MEDIA_SERVER_UNAVAILABLE", message: "Media server not configured" } });
    }

    try {
      const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
      await svc.removeParticipant(row.rtc_room_name, identity);
    } catch (err) {
      request.log.warn({ err, sessionId, identity }, "failed to kick participant");
      return reply.code(502).send({ error: { code: "MEDIA_SERVER_ERROR", message: "Failed to remove participant" } });
    }

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'participant.kick', 'participant', $2)`,
      [admin.sub, `${sessionId}/${identity}`],
    );

    return reply.send({ ok: true });
  });

  // ── Mid-call role / permission change ────────────────────────────────────────
  // Changes publish permissions live without disconnecting the participant.
  // Role is stored in DB (participant_sessions); LiveKit permissions are updated immediately.
  app.post("/rooms/:sessionId/participants/:identity/role", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["sessionId", "identity"],
        properties: {
          sessionId: { type: "string" },
          identity:  { type: "string" },
        },
      },
      body: {
        type: "object",
        required: ["role"],
        properties: {
          role: {
            type: "string",
            enum: ["host", "co_host", "guest", "viewer", "moderator"],
            description: "New role — determines publish/subscribe/admin permissions",
          },
        },
      },
    },
  }, async (request, reply) => {
    const { sessionId, identity } = request.params as { sessionId: string; identity: string };
    const { role } = request.body as { role: string };

    const result = await app.db.query(
      "SELECT rtc_room_name, status, app_id FROM sessions WHERE id = $1",
      [sessionId],
    );
    if (!result.rows.length) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }
    const session = result.rows[0] as { rtc_room_name: string; status: string; app_id: string };

    if (session.status === "ended" || session.status === "error") {
      return reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session has ended" } });
    }

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "MEDIA_SERVER_UNAVAILABLE", message: "Media server not configured" } });
    }

    // Build new permission grant for the role.
    const perm = roleToPermission(role);

    try {
      const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
      await svc.updateParticipant(session.rtc_room_name, identity, { permission: perm });
    } catch (err) {
      request.log.warn({ err, sessionId, identity, role }, "failed to update participant permissions");
      return reply.code(502).send({ error: { code: "MEDIA_SERVER_ERROR", message: "Failed to update permissions on media server" } });
    }

    // Update role in DB for the open participant_session.
    await app.db.query(
      `UPDATE participant_sessions
       SET role = $1, is_publisher = $2
       WHERE session_id = $3 AND identity = $4 AND left_at IS NULL`,
      [role, perm.canPublish, sessionId, identity],
    );

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id, metadata)
       VALUES ('admin', $1, 'participant.role_change', 'participant', $2, $3)`,
      [admin.sub, `${sessionId}/${identity}`, JSON.stringify({ new_role: role })],
    );

    return reply.send({ ok: true, identity, role, permissions: perm });
  });
}

// Map a role name to LiveKit ParticipantPermission fields.
function roleToPermission(role: string): {
  canPublish: boolean; canSubscribe: boolean; canPublishData: boolean; hidden: boolean; recorder: boolean;
} {
  switch (role) {
    case "host":
    case "co_host":
    case "guest":
      return { canPublish: true,  canSubscribe: true,  canPublishData: true,  hidden: false, recorder: false };
    case "moderator":
      return { canPublish: true,  canSubscribe: true,  canPublishData: true,  hidden: false, recorder: false };
    case "viewer":
      return { canPublish: false, canSubscribe: true,  canPublishData: false, hidden: false, recorder: false };
    default:
      return { canPublish: false, canSubscribe: true,  canPublishData: false, hidden: false, recorder: false };
  }
}
