// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { Pool } from "pg";
import { EgressClient } from "livekit-server-sdk";
import { recordParticipantJoin, recordParticipantLeave } from "../db/repositories/usage.js";
import { dispatchOutboundEvent } from "./outbound-webhook.js";

const PUBLISHER_ROLES = new Set(["host", "co_host", "guest", "moderator"]);

const EGRESS_STATUS_MAP: Record<number, string> = {
  0: "starting", 1: "active", 2: "ending", 3: "complete", 4: "failed", 5: "aborted",
};

type Logger = {
  info:  (obj: unknown, msg?: string) => void;
  warn:  (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
};

export async function processWebhookEvent(
  db: Pool,
  event: Record<string, unknown>,
  log: Logger,
): Promise<void> {
  const eventType = event["event"] as string | undefined;
  const room = event["room"] as Record<string, unknown> | undefined;
  const participant = event["participant"] as Record<string, unknown> | undefined;
  const egressInfo = event["egressInfo"] as Record<string, unknown> | undefined;
  const roomName = room?.["name"] as string | undefined;

  log.info({ eventType, roomName }, "processing webhook event");

  switch (eventType) {
    case "room_started": {
      if (!roomName) break;
      const roomStartedRow = await db.query(
        `UPDATE sessions SET status = 'active', started_at = COALESCE(started_at, NOW()), updated_at = NOW()
         WHERE rtc_room_name = $1 AND status NOT IN ('ended','error')
         RETURNING id, app_id, room_type, metadata`,
        [roomName],
      );
      void dispatchForRoom(db, eventType, roomName, event, log);
      // Auto-trigger cloud recording for broadcast sessions that have auto_record set
      if (roomStartedRow.rows.length > 0) {
        const sess = roomStartedRow.rows[0] as { id: string; app_id: string; room_type: string; metadata: Record<string, unknown> | null };
        // Roll up session count into monthly usage
        const ym = new Date().toISOString().slice(0, 7);
        void db.query(
          `INSERT INTO usage_monthly (app_id, year_month, sessions_count)
           VALUES ($1, $2, 1)
           ON CONFLICT (app_id, year_month)
           DO UPDATE SET sessions_count = usage_monthly.sessions_count + 1, updated_at = NOW()`,
          [sess.app_id, ym],
        );
        const autoRecord = sess.metadata?.["auto_record"] === true;
        if (autoRecord && sess.room_type === "broadcast") {
          // Feature gate: only record if the app has egress_enabled
          const featRow = await db.query<{ features: { egress_enabled?: boolean } }>(
            `SELECT features FROM applications WHERE id = $1`,
            [sess.app_id],
          );
          const egressEnabled = featRow.rows[0]?.features?.egress_enabled === true;
          if (egressEnabled) {
            void triggerAutoRecording(db, sess.id, sess.app_id, roomName, log);
          } else {
            log.warn({ sessionId: sess.id, appId: sess.app_id }, "auto-record skipped: egress_enabled not set for app");
          }
        }
      }
      break;
    }

    case "room_finished": {
      if (!roomName) break;
      await db.query(
        `UPDATE sessions SET status = 'ended', ended_at = COALESCE(ended_at, NOW()), updated_at = NOW()
         WHERE rtc_room_name = $1 AND status NOT IN ('ended','error')`,
        [roomName],
      );
      await db.query(
        `UPDATE egress_jobs SET status = 'aborted', ended_at = NOW(), updated_at = NOW()
         WHERE session_id = (SELECT id FROM sessions WHERE rtc_room_name = $1 LIMIT 1)
           AND status IN ('starting','active','ending')`,
        [roomName],
      );
      void dispatchForRoom(db, eventType, roomName, event, log);
      break;
    }

    case "participant_joined": {
      if (!roomName || !participant) break;
      const identity = participant["identity"] as string | undefined;
      const metadata = participant["metadata"] as string | undefined;
      log.info({ roomName, identity }, "participant joined");

      const sessionRow = await db.query(
        `SELECT id, app_id FROM sessions WHERE rtc_room_name = $1 LIMIT 1`,
        [roomName],
      );
      if (sessionRow.rows.length > 0) {
        const { id: sessionId, app_id: appId } = sessionRow.rows[0] as { id: string; app_id: string };
        let role = "guest";
        try { if (metadata) { const m = JSON.parse(metadata) as { role?: string }; role = m.role ?? role; } } catch { /* ignore */ }
        const isPublisher = PUBLISHER_ROLES.has(role);
        await recordParticipantJoin(db, { sessionId, appId, identity: identity ?? "unknown", role, isPublisher });
        await db.query(`UPDATE sessions SET updated_at = NOW() WHERE id = $1`, [sessionId]);
        await db.query(
          `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
           VALUES ('participant', $1, 'participant.join', 'session', $2)`,
          [identity ?? "unknown", sessionId],
        );
        void dispatchOutboundEvent(db, appId, eventType, roomName, sessionId,
          { identity, role, participant }, log);
      }
      break;
    }

    case "participant_left": {
      if (!roomName || !participant) break;
      const identity = participant["identity"] as string | undefined;
      const sessionRow = await db.query(
        `SELECT id, app_id FROM sessions WHERE rtc_room_name = $1 LIMIT 1`,
        [roomName],
      );
      if (sessionRow.rows.length > 0) {
        const { id: sessionId, app_id: appId } = sessionRow.rows[0] as { id: string; app_id: string };
        const usageRow = await recordParticipantLeave(db, { sessionId, identity: identity ?? "unknown" });
        await db.query(
          `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
           VALUES ('participant', $1, 'participant.leave', 'session', $2)`,
          [identity ?? "unknown", sessionId],
        );
        void dispatchOutboundEvent(db, appId, eventType, roomName, sessionId,
          { identity, participant }, log);
        // Billing hook: emit usage event and roll up into monthly counters
        if (usageRow?.durationSecs != null) {
          const billableMinutes = Math.ceil(usageRow.durationSecs / 60);
          void dispatchOutboundEvent(db, appId, "usage.participant_minute", roomName, sessionId,
            { identity, duration_secs: usageRow.durationSecs, billable_minutes: billableMinutes }, log);
          // Upsert monthly usage rollup
          const ym = new Date().toISOString().slice(0, 7); // "2026-12"
          void db.query(
            `INSERT INTO usage_monthly (app_id, year_month, participant_minutes)
             VALUES ($1, $2, $3)
             ON CONFLICT (app_id, year_month)
             DO UPDATE SET participant_minutes = usage_monthly.participant_minutes + $3,
                           updated_at = NOW()`,
            [appId, ym, billableMinutes],
          );
        }
      }
      break;
    }

    case "track_published":
    case "track_unpublished":
    case "track_subscribed":
    case "track_unsubscribed":
    case "track_muted":
    case "track_unmuted": {
      if (roomName) {
        await db.query(
          "UPDATE sessions SET updated_at = NOW() WHERE rtc_room_name = $1 AND status = 'active'",
          [roomName],
        );
      }
      break;
    }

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
      // Dispatch outbound for the session that owns this egress job.
      void (async () => {
        const ejRow = await db.query(
          `SELECT s.id, s.app_id FROM egress_jobs ej JOIN sessions s ON s.id = ej.session_id
           WHERE ej.egress_id = $1 LIMIT 1`,
          [egressId],
        );
        if (ejRow.rows.length > 0) {
          const { id: sessionId, app_id: appId } = ejRow.rows[0] as { id: string; app_id: string };
          void dispatchOutboundEvent(db, appId, eventType, roomName ?? null, sessionId,
            { egressId, status, outputUrl }, log);
        }
      })();
      break;
    }

    default:
      log.info({ eventType }, "webhook: unhandled event type (stored, not processed)");
  }
}

// Looks up appId by roomName, then dispatches. Used by room_started / room_finished
// where we don't have appId available without a query.
async function dispatchForRoom(
  db: Pool,
  eventType: string,
  roomName: string,
  event: Record<string, unknown>,
  log: Logger,
): Promise<void> {
  try {
    const row = await db.query(
      `SELECT id, app_id FROM sessions WHERE rtc_room_name = $1 LIMIT 1`,
      [roomName],
    );
    if (!row.rows.length) return;
    const { id: sessionId, app_id: appId } = row.rows[0] as { id: string; app_id: string };
    await dispatchOutboundEvent(db, appId, eventType, roomName, sessionId,
      { room: event["room"] }, log);
  } catch (err) {
    log.error({ err, eventType, roomName }, "dispatchForRoom error");
  }
}

// Auto-start a composite recording for broadcast sessions that have auto_record=true in metadata.
async function triggerAutoRecording(
  db: Pool,
  sessionId: string,
  appId: string,
  roomName: string,
  log: Logger,
): Promise<void> {
  const lkUrl = process.env["LIVEKIT_URL"] ?? "";
  const lkKey = process.env["LIVEKIT_API_KEY"] ?? "";
  const lkSecret = process.env["LIVEKIT_API_SECRET"] ?? "";
  const s3Bucket = process.env["RECORDING_S3_BUCKET"] ?? "";
  if (!lkUrl || !lkKey || !lkSecret || !s3Bucket) {
    log.warn({ sessionId }, "auto-record skipped: missing LIVEKIT or S3 config");
    return;
  }
  try {
    const egress = new EgressClient(lkUrl, lkKey, lkSecret);
    const info = await egress.startRoomCompositeEgress(roomName, {
      filepath: `recordings/${sessionId}/{time}.mp4`,
      output: { case: "s3" as const, value: { bucket: s3Bucket } },
    } as import("@livekit/protocol").EncodedFileOutput);
    const egressId = info.egressId;
    await db.query(
      `INSERT INTO egress_jobs (session_id, app_id, egress_id, type, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'recording', 'starting', NOW(), NOW())
       ON CONFLICT (egress_id) DO NOTHING`,
      [sessionId, appId, egressId],
    );
    log.info({ sessionId, egressId }, "auto-recording started");
  } catch (err) {
    log.error({ err, sessionId, roomName }, "auto-recording trigger failed");
  }
}

// Events that fail more than this many times are dead-lettered (skipped, not retried).
const MAX_RETRIES = 5;

// Reconcile up to `limit` unprocessed events, skipping dead-lettered ones.
// Returns counts so the caller can log them.
export async function reconcileWebhookEvents(
  db: Pool,
  log: Logger,
  opts: { limit?: number; maxAgeHours?: number } = {},
): Promise<{ processed: number; failed: number; deadLettered: number; total: number }> {
  const { limit = 100, maxAgeHours = 24 } = opts;

  const result = await db.query(
    `SELECT id, event_id, event_type, payload, retry_count
     FROM webhook_events
     WHERE processed_at IS NULL
       AND failed_at IS NULL
       AND created_at > NOW() - ($1 || ' hours')::interval
     ORDER BY created_at ASC
     LIMIT $2`,
    [maxAgeHours, limit],
  );

  let processed = 0;
  let failed = 0;
  let deadLettered = 0;

  for (const row of result.rows as { id: string; event_id: string; event_type: string; payload: unknown; retry_count: number }[]) {
    if (row.retry_count >= MAX_RETRIES) {
      // Mark as permanently failed so it no longer appears in the unprocessed queue.
      await db.query(
        "UPDATE webhook_events SET failed_at = COALESCE(failed_at, NOW()) WHERE id = $1",
        [row.id],
      );
      deadLettered++;
      log.warn({ eventId: row.event_id, eventType: row.event_type, retryCount: row.retry_count }, "webhook dead-lettered after max retries");
      continue;
    }

    try {
      await processWebhookEvent(db, row.payload as Record<string, unknown>, log);
      await db.query("UPDATE webhook_events SET processed_at = NOW() WHERE id = $1", [row.id]);
      processed++;
    } catch (err) {
      const nextRetry = row.retry_count + 1;
      await db.query(
        "UPDATE webhook_events SET retry_count = $1, last_error = $2 WHERE id = $3",
        [nextRetry, (err instanceof Error ? err.message : String(err)), row.id],
      );
      log.warn({ err, eventId: row.event_id, retryCount: nextRetry }, "reconcile: failed to process event");
      failed++;
    }
  }

  // Partial index no longer covers failed_at; update the query to exclude dead-lettered rows.
  return { processed, failed, deadLettered, total: result.rows.length };
}
