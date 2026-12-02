// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import { WebhookReceiver } from "livekit-server-sdk";
import { loadConfig } from "../config.js";
import { processWebhookEvent, reconcileWebhookEvents } from "../services/webhook-processor.js";

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  // Parse webhook body as raw string — required for HMAC signature verification.
  app.addContentTypeParser(
    "application/webhook+json",
    { parseAs: "string" },
    (_req, body, done) => { done(null, body); },
  );

  app.post("/webhooks/rtc", async (request, reply) => {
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
      await processWebhookEvent(db, event as unknown as Record<string, unknown>, request.log);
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

  // Manual reconciliation trigger — also called by the background cron.
  app.post("/webhooks/reconcile", async (request, reply) => {
    const counts = await reconcileWebhookEvents(request.server.db, request.log);
    return reply.send(counts);
  });
}
