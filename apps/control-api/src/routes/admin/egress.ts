// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  EgressClient,
  EncodedFileOutput,
  StreamOutput,
  StreamProtocol,
  S3Upload,
  GCPUpload,
  type EncodedOutputs,
  type RoomCompositeOptions,
  type TrackCompositeOptions,
} from "livekit-server-sdk";
import { loadConfig, type StorageConfig } from "../../config.js";
import { getAppFeatures } from "../../db/repositories/features.js";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

function egressClient(config: ReturnType<typeof loadConfig>): EgressClient {
  return new EgressClient(config.livekitApiUrl, config.livekitApiKey!, config.livekitApiSecret!);
}

function mapEgressInfo(e: { egressId?: string; status?: number; error?: string; startedAt?: bigint; endedAt?: bigint; fileResults?: { filename?: string; location?: string }[]; streamResults?: { url?: string }[]; roomName?: string }) {
  const statusMap: Record<number, string> = { 0: "starting", 1: "active", 2: "ending", 3: "complete", 4: "failed", 5: "aborted" };
  return {
    egress_id: e.egressId ?? null,
    status: statusMap[e.status ?? 0] ?? "starting",
    error: e.error || null,
    started_at: e.startedAt ? new Date(Number(e.startedAt) / 1_000_000).toISOString() : null,
    ended_at: e.endedAt ? new Date(Number(e.endedAt) / 1_000_000).toISOString() : null,
    output_url: e.fileResults?.[0]?.location ?? e.streamResults?.[0]?.url ?? null,
    room_name: e.roomName ?? null,
  };
}

export async function egressRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  // ── List all egress jobs (with optional session filter) ──────────────────────
  app.get("/egress", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          session_id: { type: "string" },
          status:     { type: "string", enum: ["starting", "active", "ending", "complete", "failed", "aborted", "active_only"] },
          limit:      { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset:     { type: "integer", minimum: 0, default: 0 },
        },
      },
    },
  }, async (request) => {
    const { session_id, status, limit = 20, offset = 0 } = request.query as {
      session_id?: string; status?: string; limit?: number; offset?: number;
    };

    const filters: string[] = [];
    const params: (string | number)[] = [limit, offset];

    if (session_id) { params.push(session_id); filters.push(`ej.session_id = $${params.length}`); }
    if (status && status !== "active_only") { params.push(status); filters.push(`ej.status = $${params.length}`); }
    if (status === "active_only") filters.push(`ej.status IN ('starting','active','ending')`);
    const where = filters.length ? "WHERE " + filters.join(" AND ") : "";

    const countParams = params.slice(2);
    const countFilters = filters.map((f, i) => f.replace(`$${i + 3}`, `$${i + 1}`));
    const countWhere = countFilters.length ? "WHERE " + countFilters.join(" AND ") : "";

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT ej.*, s.rtc_room_name, s.app_id,
                (SELECT a.name FROM applications a WHERE a.id = s.app_id) AS app_name,
                s.room_type, s.external_room_id
         FROM egress_jobs ej
         JOIN sessions s ON s.id = ej.session_id
         ${where}
         ORDER BY ej.started_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM egress_jobs ej ${countWhere}`,
        countParams,
      ),
    ]);

    return { items: rows.rows, total: (count.rows[0] as { total: number }).total };
  });

  // ── Get single egress job ────────────────────────────────────────────────────
  app.get("/egress/:egressId", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["egressId"],
        properties: { egressId: { type: "string" } },
      },
    },
  }, async (request, reply) => {
    const { egressId } = request.params as { egressId: string };

    const result = await app.db.query(
      `SELECT ej.*, s.rtc_room_name FROM egress_jobs ej
       JOIN sessions s ON s.id = ej.session_id
       WHERE ej.egress_id = $1`,
      [egressId],
    );

    if (result.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Egress job not found" } });
    }

    // Optionally refresh status from LiveKit if still running
    const job = result.rows[0] as { status: string; egress_id: string };
    if (config.livekitApiKey && config.livekitApiSecret && ["starting", "active", "ending"].includes(job.status)) {
      try {
        const client = egressClient(config);
        const infos = await client.listEgress({ egressId });
        const first = infos[0];
        if (first) {
          const live = mapEgressInfo(first);
          if (live.status !== job.status) {
            await app.db.query(
              `UPDATE egress_jobs SET status = $1, ended_at = $2, error = $3, updated_at = NOW() WHERE egress_id = $4`,
              [live.status, live.ended_at, live.error, egressId],
            );
            return { ...result.rows[0], ...live };
          }
        }
      } catch { /* best-effort */ }
    }

    return result.rows[0];
  });

  // ── Start egress on a session ────────────────────────────────────────────────
  app.post("/rooms/:sessionId/egress/start", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["sessionId"],
        properties: { sessionId: { type: "string" } },
      },
      body: {
        type: "object",
        required: ["type"],
        properties: {
          type: {
            type: "string",
            enum: ["room_composite", "track_composite", "rtmp_relay"],
            description: "room_composite records the full mixed room; track_composite mixes specific tracks; rtmp_relay pushes live to RTMP endpoints without recording",
          },
          // room_composite / track_composite shared options
          layout: { type: "string", description: "room_composite layout: speaker, grid, mobile, single-speaker" },
          // Output: record to configured storage (S3 / GCS set via server env vars)
          record_to_file: {
            type: "object",
            properties: {
              filename: { type: "string", description: "Object key / file name inside the configured bucket. Supports {room_name} and {time} tokens. Defaults to recordings/{room_name}/{time}.mp4" },
            },
          },
          // RTMP push destinations
          rtmp_destinations: {
            type: "array",
            items: {
              type: "object",
              required: ["url"],
              properties: {
                url:        { type: "string", description: "Full RTMP URL including stream key, e.g. rtmp://live.twitch.tv/live/STREAM_KEY" },
                stream_key: { type: "string", description: "Optional stream key (some servers separate URL and key)" },
              },
            },
          },
          // SRS relay shorthand (uses local SRS container)
          push_to_srs: {
            type: "boolean",
            description: "Push to local SRS container for HLS packaging (adds rtmp://srs:1935/live/{room} automatically)",
          },
          // Audio/video options
          audio_only: { type: "boolean", default: false },
          video_only: { type: "boolean", default: false },
        },
      },
    },
  }, async (request, reply) => {
    const { sessionId } = request.params as { sessionId: string };
    const body = request.body as {
      type: "room_composite" | "track_composite" | "rtmp_relay";
      layout?: string;
      record_to_file?: { filename?: string };
      rtmp_destinations?: { url: string; stream_key?: string }[];
      push_to_srs?: boolean;
      audio_only?: boolean;
      video_only?: boolean;
    };

    const sessionResult = await app.db.query(
      "SELECT rtc_room_name, status FROM sessions WHERE id = $1",
      [sessionId],
    );

    if (sessionResult.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Session not found" } });
    }

    const session = sessionResult.rows[0] as { rtc_room_name: string; status: string };

    if (session.status === "ended" || session.status === "error") {
      return reply.code(409).send({ error: { code: "SESSION_ENDED", message: "Session has ended" } });
    }

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "MEDIA_SERVER_UNAVAILABLE", message: "Media server not configured" } });
    }

    // Check egress feature flag for this app
    const sessionApp = await app.db.query("SELECT app_id FROM sessions WHERE id = $1", [sessionId]);
    if (sessionApp.rows.length > 0) {
      const appId = (sessionApp.rows[0] as { app_id: string }).app_id;
      const features = await getAppFeatures(app.db, appId);
      if (features && !features.egress_enabled) {
        return reply.code(403).send({ error: { code: "FEATURE_DISABLED", message: "Egress/recording is not enabled for this application" } });
      }
    }

    // Build RTMP URL list
    const rtmpUrls: string[] = [];
    if (body.push_to_srs) {
      rtmpUrls.push(`rtmp://srs:1935/live/${session.rtc_room_name}`);
    }
    if (body.rtmp_destinations) {
      for (const d of body.rtmp_destinations) {
        rtmpUrls.push(d.stream_key ? `${d.url}/${d.stream_key}` : d.url);
      }
    }

    // Must have at least one output target
    if (!body.record_to_file && rtmpUrls.length === 0 && body.type !== "rtmp_relay") {
      return reply.code(400).send({ error: { code: "NO_OUTPUT", message: "Provide record_to_file, rtmp_destinations, or push_to_srs" } });
    }
    if (body.type === "rtmp_relay" && rtmpUrls.length === 0) {
      return reply.code(400).send({ error: { code: "NO_OUTPUT", message: "rtmp_relay requires at least one rtmp_destinations entry or push_to_srs=true" } });
    }

    try {
      const client = egressClient(config);

      // Build file output using server-configured storage
      const fileOutput = body.record_to_file
        ? buildFileOutput(session.rtc_room_name, body.record_to_file.filename, config.storage)
        : undefined;

      const streamOutput = rtmpUrls.length > 0 ? (() => {
        const s = new StreamOutput();
        s.protocol = StreamProtocol.RTMP;
        s.urls = rtmpUrls;
        return s;
      })() : undefined;

      let egressInfo: { egressId?: string; status?: number; error?: string; startedAt?: bigint; endedAt?: bigint; fileResults?: { filename?: string; location?: string }[]; streamResults?: { url?: string }[]; roomName?: string };

      // Build output — EncodedOutputs wrapper when combining file + stream
      const outputArg: EncodedOutputs | EncodedFileOutput | StreamOutput =
        fileOutput && streamOutput
          ? ({ file: fileOutput, stream: streamOutput } as EncodedOutputs)
          : (fileOutput ?? streamOutput)!;

      if (body.type === "room_composite" || body.type === "rtmp_relay") {
        const opts: RoomCompositeOptions = {
          layout: body.layout ?? "speaker",
          audioOnly: body.audio_only ?? false,
          videoOnly: body.video_only ?? false,
        };
        egressInfo = await client.startRoomCompositeEgress(session.rtc_room_name, outputArg, opts);
      } else {
        // track_composite
        const opts: TrackCompositeOptions = {};
        egressInfo = await client.startTrackCompositeEgress(session.rtc_room_name, outputArg, opts);
      }

      const admin = request.adminUser!;
      const statusMap: Record<number, string> = { 0: "starting", 1: "active", 2: "ending", 3: "complete", 4: "failed", 5: "aborted" };
      const status = statusMap[egressInfo.status ?? 0] ?? "starting";

      await app.db.query(
        `INSERT INTO egress_jobs
           (session_id, egress_id, egress_type, status, layout, rtmp_destinations, output_type, started_by, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          sessionId,
          egressInfo.egressId,
          body.type,
          status,
          body.layout ?? "speaker",
          rtmpUrls.length > 0 ? JSON.stringify(rtmpUrls) : null,
          fileOutput ? "file" : streamOutput ? "stream" : null,
          admin.sub,
          JSON.stringify(egressInfo),
        ],
      );

      await app.db.query(
        `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
         VALUES ('admin', $1, 'egress.start', 'session', $2)`,
        [admin.sub, sessionId],
      );

      return reply.code(201).send({
        egress_id: egressInfo.egressId,
        status,
        room_name: session.rtc_room_name,
      });
    } catch (err: unknown) {
      request.log.warn({ err, sessionId }, "failed to start egress");
      const msg = err instanceof Error ? err.message : "Unknown error";
      return reply.code(502).send({ error: { code: "MEDIA_SERVER_ERROR", message: `Failed to start egress: ${msg}` } });
    }
  });

  // ── Stop an egress job ───────────────────────────────────────────────────────
  app.post("/egress/:egressId/stop", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["egressId"],
        properties: { egressId: { type: "string" } },
      },
    },
  }, async (request, reply) => {
    const { egressId } = request.params as { egressId: string };

    const result = await app.db.query(
      "SELECT id, session_id, status FROM egress_jobs WHERE egress_id = $1",
      [egressId],
    );

    if (result.rows.length === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Egress job not found" } });
    }

    const job = result.rows[0] as { id: string; session_id: string; status: string };

    if (["complete", "failed", "aborted"].includes(job.status)) {
      return reply.code(409).send({ error: { code: "ALREADY_ENDED", message: "Egress job already ended" } });
    }

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "MEDIA_SERVER_UNAVAILABLE", message: "Media server not configured" } });
    }

    try {
      const client = egressClient(config);
      await client.stopEgress(egressId);
    } catch (err: unknown) {
      request.log.warn({ err, egressId }, "failed to stop egress");
      const msg = err instanceof Error ? err.message : "Unknown error";
      return reply.code(502).send({ error: { code: "MEDIA_SERVER_ERROR", message: `Failed to stop egress: ${msg}` } });
    }

    await app.db.query(
      `UPDATE egress_jobs SET status = 'ending', updated_at = NOW() WHERE egress_id = $1`,
      [egressId],
    );

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'egress.stop', 'egress_job', $2)`,
      [admin.sub, egressId],
    );

    return reply.send({ ok: true });
  });

  // ── Sync egress status from LiveKit (webhook-less refresh) ───────────────────
  app.post("/egress/:egressId/sync", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["egressId"],
        properties: { egressId: { type: "string" } },
      },
    },
  }, async (request, reply) => {
    const { egressId } = request.params as { egressId: string };

    if (!config.livekitApiKey || !config.livekitApiSecret) {
      return reply.code(503).send({ error: { code: "MEDIA_SERVER_UNAVAILABLE", message: "Media server not configured" } });
    }

    try {
      const client = egressClient(config);
      const infos = await client.listEgress({ egressId });

      const egressInfo = infos[0];
      if (!egressInfo) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Egress job not found" } });
      }

      const live = mapEgressInfo(egressInfo);

      await app.db.query(
        `UPDATE egress_jobs
         SET status = $1, ended_at = $2, error = $3, output_url = $4, metadata = $5, updated_at = NOW()
         WHERE egress_id = $6`,
        [live.status, live.ended_at, live.error, live.output_url, JSON.stringify(egressInfo), egressId],
      );

      return reply.send(live);
    } catch (err: unknown) {
      request.log.warn({ err, egressId }, "failed to sync egress");
      const msg = err instanceof Error ? err.message : "Unknown error";
      return reply.code(502).send({ error: { code: "MEDIA_SERVER_ERROR", message: `Failed to sync: ${msg}` } });
    }
  });

  // ── Storage status — tells the UI what storage backend is configured ─────────
  app.get("/egress/storage", {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    const s = config.storage;
    if (s.type === "none") {
      return reply.send({ configured: false, type: "none", message: "No storage configured. Set STORAGE_TYPE in environment." });
    }
    if (s.type === "s3") {
      return reply.send({
        configured: true, type: "s3",
        bucket: s.bucket, region: s.region,
        endpoint: s.endpoint ?? null,
        force_path_style: s.forcePathStyle ?? false,
      });
    }
    if (s.type === "gcs") {
      return reply.send({ configured: true, type: "gcs", bucket: s.bucket });
    }
    return reply.send({ configured: false, type: "none" });
  });
}

// Build an EncodedFileOutput using server-side storage config — no credentials in the request body.
function buildFileOutput(roomName: string, filename: string | undefined, storage: StorageConfig): EncodedFileOutput {
  const f = new EncodedFileOutput();
  const key = (filename ?? `recordings/${roomName}/{time}.mp4`)
    .replace("{room_name}", roomName)
    .replace("{time}", new Date().toISOString().replace(/[:.]/g, "-"));

  if (storage.type === "s3") {
    const s3 = new S3Upload();
    s3.accessKey = storage.accessKey;
    s3.secret = storage.secret;
    s3.region = storage.region;
    s3.bucket = storage.bucket;
    if (storage.endpoint) s3.endpoint = storage.endpoint;
    if (storage.forcePathStyle) s3.forcePathStyle = storage.forcePathStyle;
    f.output = { case: "s3", value: s3 };
    f.filepath = key;
    return f;
  }

  if (storage.type === "gcs") {
    const gcs = new GCPUpload();
    gcs.bucket = storage.bucket;
    gcs.credentials = storage.credentials;
    f.output = { case: "gcp", value: gcs };
    f.filepath = key;
    return f;
  }

  // No storage — use a local path (useful for dev/test with egress container volume)
  f.filepath = `/recordings/${key}`;
  return f;
}
