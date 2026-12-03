// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { verifyCredential } from "../db/repositories/applications.js";
import {
  createSession,
  findSessionById,
  findSessionByIdempotencyKey,
  type RoomType,
} from "../db/repositories/sessions.js";
import { getAppFeatures, checkRoomTypeAllowed } from "../db/repositories/features.js";
import { loadConfig } from "../config.js";
import { checkRateLimit, getAppRateLimits } from "../services/app-rate-limiter.js";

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

    // Per-app rate limit check (limits loaded from DB, fall back to platform defaults)
    const appLimits = await getAppRateLimits(app_.db, credential.id);
    const rlResult = await checkRateLimit(app_.redis, credential.id, "sessions", appLimits);
    if (!rlResult.allowed) {
      return reply.code(429)
        .header("Retry-After", String(rlResult.retryAfter))
        .header("X-RateLimit-Reset", String(rlResult.resetAt))
        .send({ error: { code: "RATE_LIMITED", message: `Session creation limit exceeded. Retry after ${rlResult.retryAfter}s.` } });
    }

    if (!ROOM_TYPES.has(body.room_type as RoomType)) {
      return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid room_type" } });
    }

    if (body.app_id !== credential.id) {
      return reply.code(403).send({ error: { code: "FORBIDDEN", message: "app_id does not match credential" } });
    }

    // Feature enforcement
    const features = await getAppFeatures(app_.db, credential.id);
    if (features) {
      const roomTypeErr = checkRoomTypeAllowed(features, body.room_type);
      if (roomTypeErr) return reply.code(403).send({ error: { code: "FEATURE_DISABLED", message: roomTypeErr } });
      if (features.max_participants !== null && body.max_participants !== undefined) {
        if (body.max_participants > features.max_participants) {
          return reply.code(403).send({ error: { code: "FEATURE_DISABLED", message: `max_participants cannot exceed ${features.max_participants} for this application` } });
        }
      }
    }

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

    // Per-app rate limit check
    const appLimits = await getAppRateLimits(app_.db, credential.id);
    const rlResult = await checkRateLimit(app_.redis, credential.id, "tokens", appLimits);
    if (!rlResult.allowed) {
      return reply.code(429)
        .header("Retry-After", String(rlResult.retryAfter))
        .header("X-RateLimit-Reset", String(rlResult.resetAt))
        .send({ error: { code: "RATE_LIMITED", message: `Token issuance limit exceeded. Retry after ${rlResult.retryAfter}s.` } });
    }

    const session = await findSessionById(app_.db, sessionId);
    if (!session) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    if (session.appId !== credential.id) {
      return reply.code(403).send({ error: { code: "FORBIDDEN", message: "Session belongs to a different application" } });
    }

    if (session.status === "ended" || session.status === "error") {
      return reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session is no longer active" } });
    }

    // Apply app feature limits to token
    const features = await getAppFeatures(app_.db, session.appId);
    const ttlSeconds = Math.min(3600, features?.token_ttl_max ?? 3600);
    const screenShare = features?.screen_share_enabled ?? true;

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
