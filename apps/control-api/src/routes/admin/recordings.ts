// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Recording management — list completed recordings, generate signed download URLs, delete from storage.

import { S3Client, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { loadConfig } from "../../config.js";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

function s3Client(config: ReturnType<typeof loadConfig>): S3Client | null {
  if (config.storage.type !== "s3") return null;
  const s = config.storage;
  return new S3Client({
    region: s.region,
    credentials: { accessKeyId: s.accessKey, secretAccessKey: s.secret },
    ...(s.endpoint ? { endpoint: s.endpoint, forcePathStyle: s.forcePathStyle ?? false } : {}),
  });
}

export async function recordingsRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();

  // ── List recordings (completed egress jobs with file output) ─────────────────
  app.get("/recordings", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          app_id:     { type: "string" },
          session_id: { type: "string" },
          limit:      { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset:     { type: "integer", minimum: 0, default: 0 },
        },
      },
    },
  }, async (request) => {
    const { app_id, session_id, limit = 20, offset = 0 } = request.query as {
      app_id?: string; session_id?: string; limit?: number; offset?: number;
    };

    const filters = [`ej.output_type = 'file'`, `ej.status = 'complete'`];
    const params: (string | number)[] = [limit, offset];

    if (session_id) { params.push(session_id); filters.push(`ej.session_id = $${params.length}`); }
    if (app_id)     { params.push(app_id);     filters.push(`s.app_id = $${params.length}`); }

    const where = "WHERE " + filters.join(" AND ");
    const countParams = params.slice(2);
    const countFilters = filters.map((f, i) => f.includes("$") ? f.replace(/\$\d+/, `$${i - 1}`) : f);
    const countWhere = "WHERE " + countFilters.join(" AND ");

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT ej.id, ej.egress_id, ej.session_id, ej.egress_type, ej.layout,
                ej.output_url, ej.started_at, ej.ended_at, ej.status, ej.error,
                s.rtc_room_name, s.room_type, s.external_room_id, s.app_id,
                (SELECT a.name FROM applications a WHERE a.id = s.app_id) AS app_name
         FROM egress_jobs ej
         JOIN sessions s ON s.id = ej.session_id
         ${where}
         ORDER BY ej.ended_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      app.db.query(
        `SELECT COUNT(*)::int AS total FROM egress_jobs ej
         JOIN sessions s ON s.id = ej.session_id ${countWhere}`,
        countParams,
      ),
    ]);

    return {
      items: rows.rows,
      total: (count.rows[0] as { total: number }).total,
      storage_type: config.storage.type,
    };
  });

  // ── Get single recording ──────────────────────────────────────────────────────
  app.get("/recordings/:egressId", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["egressId"], properties: { egressId: { type: "string" } } },
    },
  }, async (request, reply) => {
    const { egressId } = request.params as { egressId: string };

    const result = await app.db.query(
      `SELECT ej.*, s.rtc_room_name, s.room_type, s.external_room_id, s.app_id,
              (SELECT a.name FROM applications a WHERE a.id = s.app_id) AS app_name
       FROM egress_jobs ej
       JOIN sessions s ON s.id = ej.session_id
       WHERE ej.egress_id = $1 AND ej.output_type = 'file'`,
      [egressId],
    );

    if (!result.rows.length) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Recording not found" } });
    }

    return result.rows[0];
  });

  // ── Generate a signed download URL (S3 only; GCS presigned needs oauth) ──────
  app.post("/recordings/:egressId/download-url", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["egressId"], properties: { egressId: { type: "string" } } },
      body: {
        type: "object",
        properties: {
          expires_in: { type: "integer", minimum: 60, maximum: 86400, default: 3600,
            description: "Link lifetime in seconds (60–86400). Default 1 hour." },
        },
      },
    },
  }, async (request, reply) => {
    const { egressId } = request.params as { egressId: string };
    const { expires_in = 3600 } = (request.body ?? {}) as { expires_in?: number };

    if (config.storage.type === "none") {
      return reply.code(503).send({ error: { code: "NO_STORAGE", message: "No storage backend configured" } });
    }
    if (config.storage.type === "gcs") {
      return reply.code(501).send({ error: { code: "NOT_SUPPORTED", message: "Signed URLs for GCS require service-account delegation — use the GCS console or implement ADC signing" } });
    }

    const result = await app.db.query(
      "SELECT output_url, status FROM egress_jobs WHERE egress_id = $1 AND output_type = 'file'",
      [egressId],
    );

    if (!result.rows.length) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Recording not found" } });
    }

    const job = result.rows[0] as { output_url: string | null; status: string };

    if (job.status !== "complete") {
      return reply.code(409).send({ error: { code: "NOT_COMPLETE", message: `Recording status is '${job.status}' — download only available for complete recordings` } });
    }

    if (!job.output_url) {
      return reply.code(409).send({ error: { code: "NO_URL", message: "Recording has no output URL — it may have been stored locally" } });
    }

    const client = s3Client(config);
    if (!client) {
      return reply.code(503).send({ error: { code: "STORAGE_ERROR", message: "Failed to initialise storage client" } });
    }

    // Extract S3 key from the full output URL.
    // output_url is typically the full S3 URL: https://bucket.s3.region.amazonaws.com/key
    // or s3://bucket/key — parse the key portion.
    const storage = config.storage as Extract<typeof config.storage, { type: "s3" }>;
    let key = job.output_url;
    try {
      const url = new URL(job.output_url);
      // Strip leading slash from pathname; handle virtual-hosted and path-style.
      key = url.pathname.replace(/^\/[^/]+\//, "").replace(/^\//, "");
      if (!key) key = url.pathname.slice(1); // path-style: /bucket/key
    } catch { /* not a URL — treat as a plain key */ }

    try {
      // Verify object exists before issuing a URL.
      await client.send(new HeadObjectCommand({ Bucket: storage.bucket, Key: key }));

      const downloadUrl = await getSignedUrl(
        client,
        new GetObjectCommand({ Bucket: storage.bucket, Key: key }),
        { expiresIn: expires_in },
      );

      const expiresAt = new Date(Date.now() + expires_in * 1000).toISOString();
      return reply.send({ download_url: downloadUrl, expires_at: expiresAt, key });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      request.log.warn({ err, egressId, key }, "failed to generate download URL");
      return reply.code(502).send({ error: { code: "STORAGE_ERROR", message: `Storage error: ${msg}` } });
    }
  });

  // ── Delete a recording from storage + mark job deleted ───────────────────────
  app.delete("/recordings/:egressId", {
    preHandler: requireAdmin,
    schema: {
      params: { type: "object", required: ["egressId"], properties: { egressId: { type: "string" } } },
    },
  }, async (request, reply) => {
    const { egressId } = request.params as { egressId: string };

    const result = await app.db.query(
      "SELECT output_url, status FROM egress_jobs WHERE egress_id = $1 AND output_type = 'file'",
      [egressId],
    );

    if (!result.rows.length) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Recording not found" } });
    }

    const job = result.rows[0] as { output_url: string | null; status: string };
    let storageDeleted = false;

    if (config.storage.type === "s3" && job.output_url) {
      const client = s3Client(config);
      const storage = config.storage as Extract<typeof config.storage, { type: "s3" }>;
      let key = job.output_url;
      try {
        const url = new URL(job.output_url);
        key = url.pathname.replace(/^\/[^/]+\//, "").replace(/^\//, "") || url.pathname.slice(1);
      } catch { /* treat as plain key */ }

      if (client) {
        try {
          await client.send(new DeleteObjectCommand({ Bucket: storage.bucket, Key: key }));
          storageDeleted = true;
        } catch (err) {
          request.log.warn({ err, egressId, key }, "failed to delete from storage — marking deleted in DB anyway");
        }
      }
    }

    // Mark deleted in DB (keep the row for audit purposes).
    await app.db.query(
      `UPDATE egress_jobs SET status = 'deleted', output_url = NULL, updated_at = NOW()
       WHERE egress_id = $1`,
      [egressId],
    );

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'recording.delete', 'egress_job', $2)`,
      [admin.sub, egressId],
    );

    return reply.send({ ok: true, storage_deleted: storageDeleted });
  });
}
