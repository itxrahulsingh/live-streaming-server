// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Admin-only test helpers — create a session + token without needing an app credential.
// These endpoints are authenticated with the admin JWT (same as all other /admin routes).
// Never expose session creation without auth — only admin users can call this.

import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { createSession, type RoomType } from "../../db/repositories/sessions.js";
import { loadConfig } from "../../config.js";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

const PUBLISH_ROLES = new Set(["host", "co_host", "guest", "moderator"]);

export async function testRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  // Create a test session without an app credential (admin only)
  app.post("/test-session", {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: "object",
        required: ["app_id", "external_room_id", "room_type", "host_user_id"],
        additionalProperties: false,
        properties: {
          app_id:           { type: "string" },
          external_room_id: { type: "string" },
          room_type:        { type: "string", enum: ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"] },
          host_user_id:     { type: "string" },
          max_participants: { type: "integer", minimum: 1 },
        },
      },
    },
  }, async (request, reply) => {
    const body = request.body as {
      app_id: string; external_room_id: string; room_type: string;
      host_user_id: string; max_participants?: number;
    };

    // Check app exists
    const appRow = await app.db.query("SELECT id FROM applications WHERE id = $1", [body.app_id]);
    if (appRow.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    // Test lab: always reuse the latest session for the same room ID, reactivating if ended.
    // This lets multiple tabs share a Room ID even after everyone left.
    const existing = await app.db.query(
      `SELECT id, rtc_room_name FROM sessions
       WHERE app_id = $1 AND external_room_id = $2
       ORDER BY created_at DESC LIMIT 1`,
      [body.app_id, body.external_room_id],
    );
    if (existing.rows.length > 0) {
      const row = existing.rows[0] as { id: string; rtc_room_name: string };
      // Reactivate so tokens can be issued again
      await app.db.query(
        `UPDATE sessions SET status = 'active', ended_at = NULL, updated_at = NOW() WHERE id = $1`,
        [row.id],
      );
      // Re-create the media room (no-op if already exists)
      if (config.livekitApiKey && config.livekitApiSecret) {
        try {
          const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
          await svc.createRoom({ name: row.rtc_room_name });
        } catch { /* room may already exist */ }
      }
      return reply.send({ session_id: row.id, room_name: row.rtc_room_name });
    }

    const rtcRoomName = `${body.room_type}-${randomBytes(8).toString("hex")}`;
    const session = await createSession(app.db, {
      appId:           body.app_id,
      externalRoomId:  body.external_room_id,
      roomType:        body.room_type as RoomType,
      rtcRoomName,
      hostUserId:      body.host_user_id,
      ...(body.max_participants !== undefined && { maxParticipants: body.max_participants }),
      idempotencyKey:  randomBytes(8).toString("hex"),
    });

    // Pre-create the media room
    if (config.livekitApiKey && config.livekitApiSecret) {
      try {
        const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
        await svc.createRoom({ name: session.rtcRoomName });
      } catch (err) {
        request.log.warn({ err }, "failed to pre-create media room (test)");
      }
    }

    await app.db.query(
      `UPDATE sessions SET status = 'active', started_at = NOW() WHERE id = $1`,
      [session.id],
    );

    return reply.send({ session_id: session.id, room_name: session.rtcRoomName });
  });

  // Issue a media token for a test participant (admin only)
  app.post("/test-token", {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: "object",
        required: ["session_id", "identity"],
        additionalProperties: false,
        properties: {
          session_id:   { type: "string" },
          identity:     { type: "string" },
          display_name: { type: "string" },
          role:         { type: "string", enum: ["host", "co_host", "guest", "viewer", "moderator"] },
        },
      },
    },
  }, async (request, reply) => {
    const { session_id, identity, display_name, role = "guest" } = request.body as {
      session_id: string; identity: string; display_name?: string; role?: string;
    };

    const result = await app.db.query(
      "SELECT rtc_room_name, status FROM sessions WHERE id = $1",
      [session_id],
    );
    if (result.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    const session = result.rows[0] as { rtc_room_name: string; status: string };
    if (!["active", "pending"].includes(session.status)) {
      return reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session has ended" } });
    }

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "LIVEKIT_UNAVAILABLE", message: "LiveKit not configured" } });
    }

    const canPublish = PUBLISH_ROLES.has(role);

    const at = new AccessToken(config.livekitApiKey, config.livekitApiSecret, {
      identity,
      name: display_name || identity,
      ttl: "2h",
      metadata: JSON.stringify({ role, test: true }),
    });

    at.addGrant({
      roomJoin:         true,
      room:             session.rtc_room_name,
      canPublish,
      canSubscribe:     true,
      canPublishData:   canPublish,
      hidden:           false,
      recorder:         false,
    });

    const token = await at.toJwt();

    const serverUrl = process.env["LIVEKIT_EXTERNAL_URL"] ?? config.livekitApiUrl.replace("http://", "ws://").replace("https://", "wss://");

    return reply.send({ token, server_url: serverUrl, identity, role, can_publish: canPublish });
  });
}
