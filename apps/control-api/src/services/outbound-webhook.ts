// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Delivers signed room/participant lifecycle events to customer-registered URLs.
//
// Payload format:
//   POST <customer_url>
//   Content-Type: application/json
//   X-Kliff-Signature: sha256=<hmac-hex>
//   X-Kliff-Event: <event_type>
//   X-Kliff-Delivery: <uuid>
//
// Signature: HMAC-SHA256(raw_body, endpoint.secret) — same pattern as GitHub webhooks.

import { createHmac, randomUUID } from "node:crypto";
import type { Pool } from "pg";

type Logger = {
  info:  (obj: unknown, msg?: string) => void;
  warn:  (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
};

// Max delivery attempts per event per endpoint before giving up.
const MAX_ATTEMPTS = 5;
// Per-request delivery timeout.
const DELIVERY_TIMEOUT_MS = 10_000;

export type OutboundEvent = {
  event:      string;        // e.g. "room.started", "participant.joined"
  session_id: string | null;
  room_name:  string | null;
  data:       Record<string, unknown>;
  occurred_at: string;       // ISO8601
};

// Map internal media-server event names to clean customer-facing names.
const EVENT_NAME_MAP: Record<string, string> = {
  room_started:        "room.started",
  room_finished:       "room.ended",
  participant_joined:  "participant.joined",
  participant_left:    "participant.left",
  egress_started:      "recording.started",
  egress_updated:      "recording.updated",
  egress_ended:        "recording.ended",
  track_published:     "track.published",
  track_unpublished:   "track.unpublished",
};

export function toOutboundEventName(internalType: string): string {
  return EVENT_NAME_MAP[internalType] ?? internalType;
}

function sign(body: string, secret: string): string {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

type EndpointRow = {
  id:     string;
  url:    string;
  secret: string;
  events: string[] | null;
};

async function deliverToEndpoint(
  db: Pool,
  endpoint: EndpointRow,
  event: OutboundEvent,
  attempt: number,
  log: Logger,
): Promise<boolean> {
  const deliveryId = randomUUID();
  const body = JSON.stringify({
    id:          deliveryId,
    event:       event.event,
    session_id:  event.session_id,
    room_name:   event.room_name,
    occurred_at: event.occurred_at,
    data:        event.data,
  });
  const signature = sign(body, endpoint.secret);
  const start = Date.now();
  let statusCode: number | null = null;
  let success = false;
  let error: string | null = null;

  try {
    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: {
        "Content-Type":      "application/json",
        "X-Kliff-Signature": signature,
        "X-Kliff-Event":     event.event,
        "X-Kliff-Delivery":  deliveryId,
        "User-Agent":        "Kliff-RTC-Webhooks/1.0",
      },
      body,
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    statusCode = res.status;
    // 2xx = success; anything else is a failure (customer should return 2xx quickly).
    success = res.status >= 200 && res.status < 300;
    if (!success) error = `HTTP ${res.status}`;
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  const durationMs = Date.now() - start;

  // Log delivery attempt.
  await db.query(
    `INSERT INTO outbound_webhook_deliveries
       (endpoint_id, event_type, session_id, payload, attempt, status_code, success, error, duration_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      endpoint.id,
      event.event,
      event.session_id,
      JSON.stringify({ event, deliveryId }),
      attempt,
      statusCode,
      success,
      error,
      durationMs,
    ],
  );

  if (success) {
    await db.query(
      `UPDATE app_webhook_endpoints
         SET last_success_at = NOW(), consecutive_failures = 0, last_error = NULL, updated_at = NOW()
       WHERE id = $1`,
      [endpoint.id],
    );
    log.info({ endpointId: endpoint.id, event: event.event, durationMs }, "outbound webhook delivered");
  } else {
    await db.query(
      `UPDATE app_webhook_endpoints
         SET last_failure_at = NOW(),
             consecutive_failures = consecutive_failures + 1,
             last_error = $1,
             updated_at = NOW()
       WHERE id = $2`,
      [error, endpoint.id],
    );
    // Auto-disable endpoints that have failed 20+ times consecutively (completely dead).
    await db.query(
      `UPDATE app_webhook_endpoints SET status = 'disabled', updated_at = NOW()
       WHERE id = $1 AND consecutive_failures >= 20`,
      [endpoint.id],
    );
    log.warn({ endpointId: endpoint.id, event: event.event, attempt, error, statusCode }, "outbound webhook failed");
  }

  return success;
}

// Deliver an event to all active endpoints for the given app.
// Called inline after processWebhookEvent — failures are non-fatal to the main processor.
export async function dispatchOutboundEvent(
  db: Pool,
  appId: string,
  internalEventType: string,
  roomName: string | null,
  sessionId: string | null,
  eventData: Record<string, unknown>,
  log: Logger,
): Promise<void> {
  const outboundName = toOutboundEventName(internalEventType);

  // Fetch active endpoints for this app that subscribe to this event type.
  const result = await db.query<EndpointRow>(
    `SELECT id, url, secret, events
     FROM app_webhook_endpoints
     WHERE app_id = $1
       AND status  = 'active'
       AND (events IS NULL OR $2 = ANY(events))`,
    [appId, outboundName],
  );

  if (result.rows.length === 0) return;

  const event: OutboundEvent = {
    event:       outboundName,
    session_id:  sessionId,
    room_name:   roomName,
    data:        eventData,
    occurred_at: new Date().toISOString(),
  };

  // Deliver to each endpoint independently — one failure doesn't block others.
  await Promise.allSettled(
    result.rows.map(endpoint =>
      deliverToEndpoint(db, endpoint, event, 1, log).catch(err => {
        log.error({ err, endpointId: endpoint.id }, "unexpected delivery error");
      }),
    ),
  );
}

// Retry failed deliveries — called by the background reconciler.
// Picks up deliveries where success=false and attempt < MAX_ATTEMPTS.
export async function retryFailedDeliveries(
  db: Pool,
  log: Logger,
): Promise<{ retried: number; succeeded: number }> {
  // Find endpoints with recent failures that haven't hit max attempts.
  const result = await db.query<{
    endpoint_id: string; event_type: string; session_id: string | null;
    payload: { event: OutboundEvent }; max_attempt: number;
  }>(
    `SELECT
       d.endpoint_id,
       d.event_type,
       d.session_id,
       d.payload,
       MAX(d.attempt) AS max_attempt
     FROM outbound_webhook_deliveries d
     JOIN app_webhook_endpoints e ON e.id = d.endpoint_id
     WHERE d.success = false
       AND d.delivered_at > NOW() - INTERVAL '24 hours'
       AND e.status = 'active'
     GROUP BY d.endpoint_id, d.event_type, d.session_id, d.payload
     HAVING MAX(d.attempt) < $1
        AND bool_and(d.success = false)`,
    [MAX_ATTEMPTS],
  );

  if (result.rows.length === 0) return { retried: 0, succeeded: 0 };

  let retried = 0;
  let succeeded = 0;

  for (const row of result.rows) {
    const endpointRow = await db.query<EndpointRow>(
      "SELECT id, url, secret, events FROM app_webhook_endpoints WHERE id = $1",
      [row.endpoint_id],
    );
    if (!endpointRow.rows[0]) continue;

    const ok = await deliverToEndpoint(
      db, endpointRow.rows[0], row.payload.event, row.max_attempt + 1, log,
    ).catch(() => false);
    retried++;
    if (ok) succeeded++;
  }

  return { retried, succeeded };
}
