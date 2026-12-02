// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import { WebhookReceiver } from "livekit-server-sdk";
import { loadConfig } from "../config.js";

// Map LiveKit egress status numbers → our status strings
const EGRESS_STATUS_MAP: Record<number, string> = {
  0: "starting", 1: "active", 2: "ending", 3: "complete", 4: "failed", 5: "aborted",
};

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  // Parse webhook body as raw string — required for HMAC signature verification.
  app.addContentTypeParser(
    "application/webhook+json",
    { parseAs: "string" },
    (_req, body, done) => { done(null, body); },
  );

  app.post("/webhooks/livekit", async (request, reply) => {
    const rawBody = request.body as string;
    const authHeader = request.headers["authorization"] as string | undefined;

    if (!rawBody || typeof rawBody !== "string") {
      return reply.code(400).send({ error: { code: "BAD_REQUEST", message: "Empty body" } });
    }

    if (!config.livekitWebhookSecret && !config.livekitApiKey) {
      request.log.warn("LiveKit credentials not configured; rejecting webhook");
      return reply.code(503).send({ error: { code: "NOT_CONFIGURED", message: "Webhook processing not configured" } });
    }

    const receiver = new WebhookReceiver(config.livekitApiKey!, config.livekitApiSecret!);
    let event: Awaited<ReturnType<typeof receiver.receive>>;
    try {
      event = await receiver.receive(rawBody, authHeader);
    } catch (err) {
      request.log.warn({ err }, "webhook signature verification failed");
      return reply.code(400).send({ error: { code: "INVALID_SIGNATURE", message: "Webhook signature invalid" } });
    }

    const eventId = event.id;
    if (!eventId) {
      return reply.code(400).send({ error: { code: "MISSING_EVENT_ID", message: "Event missing id" } });
    }

    const db = request.server.db;

    // Deduplicate — idempotent insert; skip if already stored.
    const inserted = await db.query(
      `INSERT INTO webhook_events (event_id, event_type, room_name, payload)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING id`,
      [eventId, event.event, event.room?.name ?? null, JSON.stringify(event)],
    );

    if ((inserted.rowCount ?? 0) === 0) {
      const existing = await db.query(
        "SELECT processed_at FROM webhook_events WHERE event_id = $1",
        [eventId],
      );
      const row = existing.rows[0] as { processed_at: Date | null } | undefined;
      if (row?.processed_at) return reply.send({ ok: true });
    }

    try {
      await processEvent(db, event as unknown as Record<string, unknown>, request.log);
      await db.query(
        "UPDATE webhook_events SET processed_at = NOW() WHERE event_id = $1",
        [eventId],
      );
    } catch (err) {
      request.log.error({ err, eventId, eventType: event.event }, "webhook processing failed — will reconcile");
      // Return 200 so LiveKit doesn't retry — event is stored for reconciliation.
    }

    return reply.send({ ok: true });
  });

  // Reconciliation endpoint — re-processes any unprocessed webhook events.
  // Can be called manually or on a timer. Admin-auth not required (internal use).
  app.post("/webhooks/reconcile", async (request, reply) => {
    const db = request.server.db;
    const result = await db.query(
      `SELECT id, event_id, event_type, payload
       FROM webhook_events
       WHERE processed_at IS NULL
         AND created_at > NOW() - INTERVAL '24 hours'
       ORDER BY created_at ASC
       LIMIT 100`,
    );

    let processed = 0;
    let failed = 0;
    for (const row of result.rows as { id: string; event_id: string; event_type: string; payload: unknown }[]) {
      try {
        await processEvent(db, row.payload as Parameters<typeof processEvent>[1], request.log);
        await db.query("UPDATE webhook_events SET processed_at = NOW() WHERE id = $1", [row.id]);
        processed++;
      } catch (err) {
        request.log.warn({ err, eventId: row.event_id }, "reconcile: failed to process event");
        failed++;
      }
    }

    return reply.send({ processed, failed, total: result.rows.length });
  });
}

// All event-type handling in one place — called both on ingest and during reconciliation.
async function processEvent(
  db: import("pg").Pool,
  event: Record<string, unknown>,
  log: { info: (obj: unknown, msg?: string) => void; warn: (obj: unknown, msg?: string) => void },
): Promise<void> {
  const eventType = event["event"] as string | undefined;
  const room = event["room"] as Record<string, unknown> | undefined;
  const participant = event["participant"] as Record<string, unknown> | undefined;
  const egressInfo = event["egressInfo"] as Record<string, unknown> | undefined;
  const roomName = room?.["name"] as string | undefined;

  log.info({ eventType, roomName }, "processing webhook event");

  switch (eventType) {
    // ── Room lifecycle ──────────────────────────────────────────────────────────
    case "room_started": {
      if (!roomName) break;
      await db.query(
        `UPDATE sessions SET status = 'active', started_at = COALESCE(started_at, NOW()), updated_at = NOW()
         WHERE livekit_room_name = $1 AND status NOT IN ('ended','error')`,
        [roomName],
      );
      break;
    }

    case "room_finished": {
      if (!roomName) break;
      await db.query(
        `UPDATE sessions SET status = 'ended', ended_at = COALESCE(ended_at, NOW()), updated_at = NOW()
         WHERE livekit_room_name = $1 AND status NOT IN ('ended','error')`,
        [roomName],
      );
      // Also mark any still-active egress jobs for this room as ended.
      await db.query(
        `UPDATE egress_jobs SET status = 'aborted', ended_at = NOW(), updated_at = NOW()
         WHERE session_id = (SELECT id FROM sessions WHERE livekit_room_name = $1 LIMIT 1)
           AND status IN ('starting','active','ending')`,
        [roomName],
      );
      break;
    }

    // ── Participant lifecycle ───────────────────────────────────────────────────
    case "participant_joined": {
      if (!roomName || !participant) break;
      const identity = participant["identity"] as string | undefined;
      const metadata = participant["metadata"] as string | undefined;
      log.info({ roomName, identity }, "participant joined");
      // Insert or update a participant record if you add a participants table later.
      // For now: bump session updated_at so dashboards see activity.
      await db.query(
        `UPDATE sessions SET updated_at = NOW()
         WHERE livekit_room_name = $1 AND status = 'active'`,
        [roomName],
      );
      // Audit the join event.
      await db.query(
        `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
         SELECT 'participant', $1, 'participant.join', 'session', s.id
         FROM sessions s WHERE s.livekit_room_name = $2 LIMIT 1`,
        [identity ?? "unknown", roomName],
      );
      void metadata; // available for future use
      break;
    }

    case "participant_left": {
      if (!roomName || !participant) break;
      const identity = participant["identity"] as string | undefined;
      await db.query(
        `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
         SELECT 'participant', $1, 'participant.leave', 'session', s.id
         FROM sessions s WHERE s.livekit_room_name = $2 LIMIT 1`,
        [identity ?? "unknown", roomName],
      );
      break;
    }

    // ── Track events ────────────────────────────────────────────────────────────
    case "track_published":
    case "track_unpublished":
    case "track_subscribed":
    case "track_unsubscribed":
    case "track_muted":
    case "track_unmuted": {
      // Lightweight — just touch updated_at so live dashboards refresh.
      if (roomName) {
        await db.query(
          "UPDATE sessions SET updated_at = NOW() WHERE livekit_room_name = $1 AND status = 'active'",
          [roomName],
        );
      }
      break;
    }

    // ── Egress lifecycle ────────────────────────────────────────────────────────
    case "egress_started":
    case "egress_updated":
    case "egress_ended": {
      if (!egressInfo) break;
      const egressId = egressInfo["egressId"] as string | undefined;
      if (!egressId) break;

      const rawStatus = egressInfo["status"] as number | undefined;
      const status = EGRESS_STATUS_MAP[rawStatus ?? 0] ?? "starting";
      const error = (egressInfo["error"] as string | undefined) || null;

      const startedAt = egressInfo["startedAt"]
        ? new Date(Number(egressInfo["startedAt"]) / 1_000_000).toISOString()
        : null;
      const endedAt = egressInfo["endedAt"]
        ? new Date(Number(egressInfo["endedAt"]) / 1_000_000).toISOString()
        : null;

      // Extract output URL from file or stream results
      const fileResults = egressInfo["fileResults"] as Array<{ location?: string }> | undefined;
      const streamResults = egressInfo["streamResults"] as Array<{ url?: string }> | undefined;
      const outputUrl = fileResults?.[0]?.location ?? streamResults?.[0]?.url ?? null;

      await db.query(
        `UPDATE egress_jobs
         SET status = $1, error = $2, started_at = COALESCE(started_at, $3),
             ended_at = COALESCE($4::timestamptz, ended_at),
             output_url = COALESCE($5, output_url),
             metadata = $6, updated_at = NOW()
         WHERE egress_id = $7`,
        [status, error, startedAt, endedAt, outputUrl, JSON.stringify(egressInfo), egressId],
      );
      break;
    }

    default:
      log.info({ eventType }, "webhook: unhandled event type (stored, not processed)");
  }
}
