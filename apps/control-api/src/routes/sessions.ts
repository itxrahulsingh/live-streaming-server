// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { AccessToken, RoomServiceClient, TrackSource, ParticipantInfo } from "livekit-server-sdk";
import { verifyCredential } from "../db/repositories/applications.js";
import {
  createSession,
  findSessionById,
  findSessionByIdempotencyKey,
  updateSessionStatus,
  type RoomType,
} from "../db/repositories/sessions.js";
import { getAppConfig, checkRoomTypeAllowed, type PlanLimits } from "../db/repositories/features.js";
import { loadConfig } from "../config.js";
import { checkRateLimit } from "../services/app-rate-limiter.js";

const ROOM_TYPES = new Set<RoomType>([
  "one_to_one",
  "group_call",
  "voice_room",
  "pk_battle",
  "broadcast",
]);

const ROLES = new Set(["host", "co_host", "guest", "viewer", "moderator"]);

async function extractCredential(app: FastifyInstance, authHeader: string | undefined) {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const raw = authHeader.slice(7);
  if (!raw) return null;
  return verifyCredential(app.db, raw);
}

export async function sessionRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  app.post("/sessions", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    schema: {
      tags: ["Sessions"],
      summary: "Create a session",
      description: "Creates a new live session (room) and registers it in the platform. The host's backend calls this — never call it from a mobile client directly. Supports idempotency keys for safe retries.",
      security: [{ AppCredential: [] }],
      body: {
        type: "object",
        required: ["app_id", "external_room_id", "room_type", "host_user_id"],
        additionalProperties: false,
        properties: {
          app_id:            { type: "string", minLength: 1, description: "Your application ID (from admin panel)" },
          external_room_id:  { type: "string", minLength: 1, description: "Your own room identifier (e.g. chat room ID in your database)" },
          room_type:         { type: "string", enum: ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"], description: "Type of session" },
          host_user_id:      { type: "string", minLength: 1, description: "Your user ID for the session host" },
          max_participants:  { type: "integer", minimum: 1, description: "Optional hard cap on participants" },
          idempotency_key:   { type: "string", minLength: 1, description: "Optional unique key — repeat requests with the same key return the original session instead of creating a duplicate" },
        },
      },
      response: {
        201: {
          description: "Session created",
          type: "object",
          properties: {
            session_id:        { type: "string", format: "uuid", description: "Platform session ID — store this, you need it to issue tokens" },
            room_name:         { type: "string", description: "Internal room name (used to validate tokens)" },
            status:            { type: "string", enum: ["pending", "active", "ended", "error"] },
            created_at:        { type: "string", format: "date-time" },
          },
        },
        "4xx": {
          description: "Client error",
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: {
                code:    { type: "string" },
                message: { type: "string" },
              },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const app_ = request.server;
    const credential = await extractCredential(app_, request.headers.authorization);
    if (!credential) {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid or missing credential" } });
    }

    const body = request.body as {
      app_id: string; external_room_id: string; room_type: string;
      host_user_id: string; max_participants?: number; idempotency_key?: string;
    };

    if (!ROOM_TYPES.has(body.room_type as RoomType)) {
      return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid room_type" } });
    }

    if (body.app_id !== credential.id) {
      return reply.code(403).send({ error: { code: "FORBIDDEN", message: "app_id does not match credential" } });
    }

    // Single DB round-trip for features, rate limits, and plan limits (cached 120s)
    const { features, rateLimits, planLimits } = await getAppConfig(app_.db, credential.id);
    const rlResult = await checkRateLimit(app_.redis, credential.id, "sessions", rateLimits);
    if (!rlResult.allowed) {
      return reply.code(429)
        .header("Retry-After", String(rlResult.retryAfter))
        .header("X-RateLimit-Reset", String(rlResult.resetAt))
        .send({ error: { code: "RATE_LIMITED", message: `Session creation limit exceeded. Retry after ${rlResult.retryAfter}s.` } });
    }

    if (features) {
      const roomTypeErr = checkRoomTypeAllowed(features, body.room_type);
      if (roomTypeErr) return reply.code(403).send({ error: { code: "FEATURE_DISABLED", message: roomTypeErr } });
      if (features.max_participants !== null && body.max_participants !== undefined) {
        if (body.max_participants > features.max_participants) {
          return reply.code(403).send({ error: { code: "FEATURE_DISABLED", message: `max_participants cannot exceed ${features.max_participants} for this application` } });
        }
      }
    }

    // Plan limit: monthly session cap
    const planErr = await checkPlanSessionLimit(app_.db, credential.id, planLimits);
    if (planErr) return reply.code(429).send({ error: { code: "PLAN_LIMIT_EXCEEDED", message: planErr, upgrade_url: "/admin/subscriptions" } });

    if (body.idempotency_key) {
      const existing = await findSessionByIdempotencyKey(app_.db, credential.id, body.idempotency_key);
      if (existing) {
        return reply.send({
          session_id: existing.id,
          room_name: existing.rtcRoomName,
          status: existing.status,
          created_at: existing.createdAt,
        });
      }
    }

    const roomSuffix = randomBytes(8).toString("base64url");
    const rtcRoomName = `${body.room_type}-${roomSuffix}`;

    const session = await createSession(app_.db, {
      appId: credential.id,
      externalRoomId: body.external_room_id,
      roomType: body.room_type as RoomType,
      rtcRoomName,
      hostUserId: body.host_user_id,
      ...(body.max_participants !== undefined && { maxParticipants: body.max_participants }),
      ...(body.idempotency_key !== undefined && { idempotencyKey: body.idempotency_key }),
    });

    if (config.livekitApiKey && config.livekitApiSecret) {
      try {
        const svc = new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey, config.livekitApiSecret);
        await svc.createRoom({
          name: rtcRoomName,
          emptyTimeout: 300,
          ...(body.max_participants !== undefined && { maxParticipants: body.max_participants }),
        });
      } catch (err) {
        request.log.warn({ err }, "failed to pre-create media room; session recorded but room may not exist yet");
      }
    }

    return reply.code(201).send({
      session_id: session.id,
      room_name: session.rtcRoomName,
      status: session.status,
      created_at: session.createdAt,
    });
  });

  // GET /sessions/:sessionId/hls — get HLS playback URL for broadcast sessions
  app.get("/sessions/:sessionId/hls", {
    config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    schema: {
      tags: ["Sessions"],
      summary: "Get HLS stream URL",
      description: "Returns the HLS manifest URL for a broadcast session. Only available when the session has an active egress pushing to SRS.",
      security: [{ AppCredential: [] }],
      params: {
        type: "object",
        required: ["sessionId"],
        properties: {
          sessionId: { type: "string" },
        },
      },
      response: {
        200: {
          type: "object",
          properties: {
            hls_url:    { type: "string", description: "HLS manifest URL (.m3u8) — pass to your HLS player" },
            room_name:  { type: "string" },
            status:     { type: "string" },
          },
        },
        "4xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
      },
    },
  }, async (request, reply) => {
    const app_ = request.server;
    const credential = await extractCredential(app_, request.headers.authorization);
    if (!credential) {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid or missing credential" } });
    }
    const { sessionId } = request.params as { sessionId: string };
    const session = await findSessionById(app_.db, sessionId);
    if (!session) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    if (session.appId !== credential.id) return reply.code(403).send({ error: { code: "FORBIDDEN", message: "Session belongs to a different application" } });
    if (session.roomType !== "broadcast") {
      return reply.code(400).send({ error: { code: "NOT_BROADCAST", message: "HLS is only available for broadcast sessions" } });
    }
    const hlsBase = process.env["HLS_BASE_URL"] ?? `${config.livekitUrl.replace(/^wss?:\/\//, "https://")}/hls`;
    return {
      hls_url:   `${hlsBase}/${session.rtcRoomName}.m3u8`,
      room_name: session.rtcRoomName,
      status:    session.status,
    };
  });

  // GET /sessions/:sessionId — check session status (safe to call from your backend)
  app.get("/sessions/:sessionId", {
    config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    schema: {
      tags: ["Sessions"],
      summary: "Get session status",
      description: "Returns the current status and metadata of a session. Use this to check if a session is still active before issuing tokens.",
      security: [{ AppCredential: [] }],
      params: {
        type: "object",
        required: ["sessionId"],
        properties: {
          sessionId: { type: "string", description: "Platform session ID" },
        },
      },
      response: {
        200: {
          type: "object",
          properties: {
            session_id:       { type: "string", format: "uuid" },
            external_room_id: { type: "string" },
            room_type:        { type: "string" },
            status:           { type: "string", enum: ["pending", "active", "ended", "error"] },
            host_user_id:     { type: "string" },
            max_participants: { type: ["integer", "null"] },
            started_at:       { type: ["string", "null"], format: "date-time" },
            ended_at:         { type: ["string", "null"], format: "date-time" },
            created_at:       { type: "string", format: "date-time" },
          },
        },
        "4xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
      },
    },
  }, async (request, reply) => {
    const app_ = request.server;
    const credential = await extractCredential(app_, request.headers.authorization);
    if (!credential) {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid or missing credential" } });
    }

    const { sessionId } = request.params as { sessionId: string };
    const session = await findSessionById(app_.db, sessionId);

    if (!session) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    if (session.appId !== credential.id) {
      return reply.code(403).send({ error: { code: "FORBIDDEN", message: "Session belongs to a different application" } });
    }

    return {
      session_id:       session.id,
      external_room_id: session.externalRoomId,
      room_type:        session.roomType,
      status:           session.status,
      host_user_id:     session.hostUserId,
      max_participants: session.maxParticipants,
      started_at:       session.startedAt,
      ended_at:         session.endedAt,
      created_at:       session.createdAt,
    };
  });

  app.post("/sessions/:sessionId/token", {
    config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    schema: {
      tags: ["Tokens"],
      summary: "Issue a participant token",
      description: "Issues a short-lived JWT for a participant to join a session. Call this from your backend for each user who needs to join — never derive tokens on the client. The token expires in 1 hour.",
      security: [{ AppCredential: [] }],
      params: {
        type: "object",
        required: ["sessionId"],
        properties: {
          sessionId: { type: "string", description: "Platform session ID returned by POST /sessions" },
        },
      },
      body: {
        type: "object",
        required: ["user_id", "role"],
        additionalProperties: false,
        properties: {
          user_id:      { type: "string", minLength: 1, description: "Your user identifier — becomes the participant identity in the room" },
          role:         { type: "string", enum: ["host", "co_host", "guest", "viewer", "moderator"], description: "Determines publish/subscribe permissions (see role table in docs)" },
          display_name: { type: "string", description: "Human-readable display name shown in the room" },
        },
      },
      response: {
        200: {
          description: "Token issued",
          type: "object",
          properties: {
            token:      { type: "string", description: "JWT — pass directly to the Kliff RTC SDK connect() call" },
            server_url: { type: "string", description: "WebSocket URL for the media server — also pass to connect()" },
            expires_at:  { type: "string", format: "date-time", description: "Token expiry (1 hour from issuance)" },
          },
        },
        "4xx": {
          description: "Client error",
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: {
                code:    { type: "string" },
                message: { type: "string" },
              },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const app_ = request.server;
    const credential = await extractCredential(app_, request.headers.authorization);
    if (!credential) {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid or missing credential" } });
    }

    const { sessionId } = request.params as { sessionId: string };
    const body = request.body as { user_id: string; role: string; display_name?: string };

    if (!ROLES.has(body.role)) {
      return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid role" } });
    }

    // Fetch app config + session in parallel — both are independent lookups
    const [{ features, rateLimits, planLimits }, session] = await Promise.all([
      getAppConfig(app_.db, credential.id),
      findSessionById(app_.db, sessionId),
    ]);

    const rlResult = await checkRateLimit(app_.redis, credential.id, "tokens", rateLimits);
    if (!rlResult.allowed) {
      return reply.code(429)
        .header("Retry-After", String(rlResult.retryAfter))
        .header("X-RateLimit-Reset", String(rlResult.resetAt))
        .send({ error: { code: "RATE_LIMITED", message: `Token issuance limit exceeded. Retry after ${rlResult.retryAfter}s.` } });
    }

    if (!session) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    if (session.appId !== credential.id) {
      return reply.code(403).send({ error: { code: "FORBIDDEN", message: "Session belongs to a different application" } });
    }

    if (session.status === "ended" || session.status === "error") {
      return reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session is no longer active" } });
    }

    // Plan limit: max participants per session (viewers don't count as publishers but still consume a slot)
    if (planLimits.max_participants_per_session !== null) {
      const countRow = await app_.db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM participant_sessions
         WHERE session_id = $1 AND left_at IS NULL`,
        [sessionId],
      );
      const current = parseInt(countRow.rows[0]?.cnt ?? "0", 10);
      if (current >= planLimits.max_participants_per_session) {
        return reply.code(429).send({
          error: {
            code: "PLAN_LIMIT_EXCEEDED",
            message: `Session is full. Plan allows ${planLimits.max_participants_per_session} participants. Upgrade your plan to allow more.`,
            upgrade_url: "/admin/subscriptions",
          },
        });
      }
    }

    const ttlSeconds = Math.min(3600, features.token_ttl_max);
    const screenShare = features.screen_share_enabled;

    const grant = buildGrant(session.rtcRoomName, body.role, screenShare);

    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    const token = new AccessToken(config.livekitApiKey, config.livekitApiSecret, {
      identity: body.user_id,
      ttl: ttlSeconds,
      ...(body.display_name !== undefined && { name: body.display_name }),
    });
    token.addGrant(grant);

    return reply.send({
      token: await token.toJwt(),
      server_url: config.livekitUrl,
      expires_at: expiresAt,
    });
  });

  // ── POST /sessions/:sessionId/token/refresh ──────────────────────────────
  // Issues a fresh token for a participant whose previous token is about to expire.
  // App credential required — mobile client calls your backend, backend calls this.
  app.post("/sessions/:sessionId/token/refresh", {
    config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    schema: {
      tags: ["Tokens"],
      summary: "Refresh a participant token",
      description: "Issues a fresh JWT for a participant to extend their session beyond the original token TTL. Call from your backend before the token expires (check expires_at). App credential required.",
      security: [{ AppCredential: [] }],
      params: {
        type: "object",
        required: ["sessionId"],
        properties: { sessionId: { type: "string" } },
      },
      body: {
        type: "object",
        required: ["user_id", "role"],
        additionalProperties: false,
        properties: {
          user_id:      { type: "string", minLength: 1 },
          role:         { type: "string", enum: ["host", "co_host", "guest", "viewer", "moderator"] },
          display_name: { type: "string" },
        },
      },
      response: {
        200: {
          type: "object",
          properties: {
            token:      { type: "string" },
            server_url: { type: "string" },
            expires_at: { type: "string", format: "date-time" },
          },
        },
        "4xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
      },
    },
  }, async (request, reply) => {
    const app_ = request.server;
    const credential = await extractCredential(app_, request.headers.authorization);
    if (!credential) return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid or missing credential" } });

    const { sessionId } = request.params as { sessionId: string };
    const body = request.body as { user_id: string; role: string; display_name?: string };

    if (!ROLES.has(body.role)) return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid role" } });

    const [{ features, rateLimits }, session] = await Promise.all([
      getAppConfig(app_.db, credential.id),
      findSessionById(app_.db, sessionId),
    ]);

    const rlResult = await checkRateLimit(app_.redis, credential.id, "tokens", rateLimits);
    if (!rlResult.allowed) {
      return reply.code(429)
        .header("Retry-After", String(rlResult.retryAfter))
        .send({ error: { code: "RATE_LIMITED", message: `Token limit exceeded. Retry after ${rlResult.retryAfter}s.` } });
    }

    if (!session) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    if (session.appId !== credential.id) return reply.code(403).send({ error: { code: "FORBIDDEN", message: "Session belongs to a different application" } });
    if (session.status === "ended" || session.status === "error") return reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session is no longer active" } });

    const ttlSeconds = Math.min(3600, features.token_ttl_max);
    const screenShare = features.screen_share_enabled;
    const grant = buildGrant(session.rtcRoomName, body.role, screenShare);
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    const token = new AccessToken(config.livekitApiKey, config.livekitApiSecret, {
      identity: body.user_id,
      ttl: ttlSeconds,
      ...(body.display_name !== undefined && { name: body.display_name }),
    });
    token.addGrant(grant);

    return reply.send({
      token: await token.toJwt(),
      server_url: config.livekitUrl,
      expires_at: expiresAt,
    });
  });

  // ── POST /sessions/:sessionId/end ─────────────────────────────────────────
  // Terminates the session: removes all participants from the media room and
  // marks it ended in the DB. Only callable with an app credential (Bearer).
  // Mobile participant tokens do NOT have this permission.
  app.post("/sessions/:sessionId/end", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    schema: {
      tags: ["Sessions"],
      summary: "End a session",
      description: "Forcibly ends a live session and removes all participants. Call from your backend only — never from a mobile client. The session cannot be restarted after this.",
      security: [{ AppCredential: [] }],
      params: {
        type: "object",
        required: ["sessionId"],
        properties: { sessionId: { type: "string" } },
      },
      response: {
        200: {
          type: "object",
          properties: {
            session_id: { type: "string" },
            status:     { type: "string", enum: ["ended"] },
            ended_at:   { type: "string", format: "date-time" },
          },
        },
        "4xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
        "5xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
      },
    },
  }, async (request, reply) => {
    const app_ = request.server;
    const credential = await extractCredential(app_, request.headers.authorization);
    if (!credential) return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid or missing credential" } });

    const { sessionId } = request.params as { sessionId: string };
    const session = await resolveSession(app_.db, sessionId, credential.id, reply);
    if (!session) return;

    // 1. Tell the media server to delete the room (kicks everyone)
    if (config.livekitApiKey && config.livekitApiSecret) {
      try {
        await roomSvc(config).deleteRoom(session.rtcRoomName);
      } catch (err) {
        request.log.warn({ err, sessionId }, "media room delete failed; marking session ended anyway");
      }
    }

    // 2. Mark ended in DB
    await updateSessionStatus(app_.db, session.id, "ended");

    return reply.send({
      session_id: session.id,
      status: "ended",
      ended_at: new Date().toISOString(),
    });
  });

  // ── POST /sessions/:sessionId/participants/:identity/kick ─────────────────
  // Removes one participant from the live room. App credential required.
  app.post("/sessions/:sessionId/participants/:identity/kick", {
    config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    schema: {
      tags: ["Sessions"],
      summary: "Kick a participant",
      description: "Removes a single participant from the room. They can rejoin unless you also revoke their token or end the session. App credential required — not callable from mobile.",
      security: [{ AppCredential: [] }],
      params: {
        type: "object",
        required: ["sessionId", "identity"],
        properties: {
          sessionId: { type: "string" },
          identity:  { type: "string", description: "user_id used when the token was issued" },
        },
      },
      body: {
        type: "object",
        additionalProperties: false,
        properties: {
          reason: { type: "string", description: "Optional reason (logged in audit trail)" },
        },
      },
      response: {
        200: {
          type: "object",
          properties: {
            kicked:   { type: "boolean" },
            identity: { type: "string" },
          },
        },
        "4xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
        "5xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
      },
    },
  }, async (request, reply) => {
    const app_ = request.server;
    const credential = await extractCredential(app_, request.headers.authorization);
    if (!credential) return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid or missing credential" } });

    const { sessionId, identity } = request.params as { sessionId: string; identity: string };
    const body = (request.body ?? {}) as { reason?: string };

    const session = await resolveSession(app_.db, sessionId, credential.id, reply);
    if (!session) return;

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "NOT_CONFIGURED", message: "Media server credentials not set" } });
    }

    try {
      await roomSvc(config).removeParticipant(session.rtcRoomName, identity);
    } catch (err: unknown) {
      // 404 from media server = participant not in room — treat as success
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes("404") && !msg.toLowerCase().includes("not found")) {
        request.log.warn({ err, sessionId, identity }, "kick participant failed");
        return reply.code(502).send({ error: { code: "MEDIA_ERROR", message: "Failed to remove participant from room" } });
      }
    }

    request.log.info({ sessionId, identity, reason: body.reason ?? null }, "participant kicked");
    return reply.send({ kicked: true, identity });
  });

  // ── POST /sessions/:sessionId/participants/:identity/mute ─────────────────
  // Server-side mutes one participant's microphone (and optionally camera).
  // App credential required — not callable from mobile.
  app.post("/sessions/:sessionId/participants/:identity/mute", {
    config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
    schema: {
      tags: ["Sessions"],
      summary: "Mute a participant",
      description: "Server-side mutes a participant's microphone (and optionally camera). The participant cannot unmute themselves after a server mute. App credential required.",
      security: [{ AppCredential: [] }],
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
        additionalProperties: false,
        properties: {
          mute_camera: { type: "boolean", default: false, description: "Also mute camera (default: microphone only)" },
        },
      },
      response: {
        200: {
          type: "object",
          properties: {
            muted:    { type: "boolean" },
            identity: { type: "string" },
            tracks:   { type: "array", items: { type: "string" } },
          },
        },
        "4xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
        "5xx": { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
      },
    },
  }, async (request, reply) => {
    const app_ = request.server;
    const credential = await extractCredential(app_, request.headers.authorization);
    if (!credential) return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid or missing credential" } });

    const { sessionId, identity } = request.params as { sessionId: string; identity: string };
    const body = (request.body ?? {}) as { mute_camera?: boolean };

    const session = await resolveSession(app_.db, sessionId, credential.id, reply);
    if (!session) return;

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "NOT_CONFIGURED", message: "Media server credentials not set" } });
    }

    const svc = roomSvc(config);
    const mutedTracks: string[] = [];

    try {
      // Get participant's published tracks then mute each one
      const participants = await svc.listParticipants(session.rtcRoomName);
      const participant = participants.find((p: ParticipantInfo) => p.identity === identity);

      if (!participant) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Participant not in room" } });
      }

      for (const pub of participant.tracks ?? []) {
        const isMic = pub.source === 1; // TrackSource.MICROPHONE = 1
        const isCam = pub.source === 2; // TrackSource.CAMERA = 2
        if (isMic || (body.mute_camera && isCam)) {
          await svc.mutePublishedTrack(session.rtcRoomName, identity, pub.sid, true);
          mutedTracks.push(isMic ? "microphone" : "camera");
        }
      }
    } catch (err) {
      request.log.warn({ err, sessionId, identity }, "mute participant failed");
      return reply.code(502).send({ error: { code: "MEDIA_ERROR", message: "Failed to mute participant" } });
    }

    request.log.info({ sessionId, identity, mutedTracks }, "participant muted by server");
    return reply.send({ muted: true, identity, tracks: mutedTracks });
  });
}

// ── Helper: build a RoomServiceClient from config ──────────────────────────────
function roomSvc(config: ReturnType<typeof loadConfig>): RoomServiceClient {
  return new RoomServiceClient(config.livekitApiUrl, config.livekitApiKey!, config.livekitApiSecret!);
}

// ── Helper: resolve session and verify it belongs to the credential ───────────
async function resolveSession(
  db: import("pg").Pool,
  sessionId: string,
  credentialAppId: string,
  reply: import("fastify").FastifyReply,
) {
  const session = await findSessionById(db, sessionId);
  if (!session) {
    await reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    return null;
  }
  if (session.appId !== credentialAppId) {
    await reply.code(403).send({ error: { code: "FORBIDDEN", message: "Session belongs to a different application" } });
    return null;
  }
  if (session.status === "ended" || session.status === "error") {
    await reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session is no longer active" } });
    return null;
  }
  return session;
}

// Returns an error message if the app has exceeded its monthly session limit, null if OK.
async function checkPlanSessionLimit(
  db: import("pg").Pool,
  appId: string,
  planLimits: PlanLimits,
): Promise<string | null> {
  if (planLimits.max_sessions_per_month === null) return null; // unlimited
  const ym = new Date().toISOString().slice(0, 7);
  const row = await db.query<{ sessions_count: number }>(
    `SELECT sessions_count FROM usage_monthly WHERE app_id = $1 AND year_month = $2`,
    [appId, ym],
  );
  const used = row.rows[0]?.sessions_count ?? 0;
  if (used >= planLimits.max_sessions_per_month) {
    return `Monthly session limit reached (${used}/${planLimits.max_sessions_per_month}) on the ${planLimits.plan_display_name} plan. Upgrade to continue.`;
  }
  return null;
}

const NO_SCREEN_SHARE_SOURCES = [TrackSource.CAMERA, TrackSource.MICROPHONE];

function buildGrant(room: string, role: string, screenShare = true) {
  const sources = screenShare ? undefined : NO_SCREEN_SHARE_SOURCES;
  switch (role) {
    case "host":
    case "co_host":
      return { room, roomJoin: true, canPublish: true, canSubscribe: true, ...(sources ? { canPublishSources: sources } : {}) };
    case "moderator":
      return { room, roomJoin: true, canPublish: true, canSubscribe: true, roomAdmin: true, ...(sources ? { canPublishSources: sources } : {}) };
    case "guest":
      return { room, roomJoin: true, canPublish: true, canSubscribe: true, ...(sources ? { canPublishSources: sources } : {}) };
    case "viewer":
      return { room, roomJoin: true, canPublish: false, canSubscribe: true };
    default:
      return { room, roomJoin: true, canPublish: false, canSubscribe: true };
  }
}
