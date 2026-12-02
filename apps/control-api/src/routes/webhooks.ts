// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import { WebhookReceiver } from "livekit-server-sdk";
import { loadConfig } from "../config.js";
import { updateSessionStatus } from "../db/repositories/sessions.js";

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  // Parse webhook body as raw string — required for signature verification.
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

    if (!config.livekitWebhookSecret) {
      request.log.warn("LIVEKIT_WEBHOOK_SECRET not configured; rejecting webhook");
      return reply.code(503).send({ error: { code: "NOT_CONFIGURED", message: "Webhook processing not configured" } });
    }

    const receiver = new WebhookReceiver(config.livekitApiKey, config.livekitApiSecret);
    let event;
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

    // Deduplicate: insert returns nothing on conflict, then check processed_at.
    const inserted = await db.query(
      `INSERT INTO webhook_events (event_id, event_type, room_name, payload)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING id`,
      [eventId, event.event, event.room?.name ?? null, JSON.stringify(event)],
    );

    if ((inserted.rowCount ?? 0) === 0) {
      // Already stored; check if processed.
      const existing = await db.query(
        "SELECT processed_at FROM webhook_events WHERE event_id = $1",
        [eventId],
      );
      const row = existing.rows[0] as { processed_at: Date | null } | undefined;
      if (row?.processed_at) {
        return reply.send({ ok: true });
      }
    }

    try {
      const roomName = event.room?.name;

      if (event.event === "room_started" && roomName) {
        const session = await db.query(
          "SELECT id FROM sessions WHERE livekit_room_name = $1",
          [roomName],
        );
        const sessionRow = session.rows[0] as { id: string } | undefined;
        if (sessionRow) {
          await updateSessionStatus(db, sessionRow.id, "active", { startedAt: new Date() });
        }
      } else if (event.event === "room_finished" && roomName) {
        const session = await db.query(
          "SELECT id FROM sessions WHERE livekit_room_name = $1",
          [roomName],
        );
        const sessionRow = session.rows[0] as { id: string } | undefined;
        if (sessionRow) {
          await updateSessionStatus(db, sessionRow.id, "ended", { endedAt: new Date() });
        }
      }

      await db.query(
        "UPDATE webhook_events SET processed_at = NOW() WHERE event_id = $1",
        [eventId],
      );
    } catch (err) {
      request.log.error({ err, eventId }, "webhook processing failed");
      // Do not return 500 — event is stored; will be reconciled.
    }

    return reply.send({ ok: true });
  });
}
