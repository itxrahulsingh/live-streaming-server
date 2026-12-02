// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { hashCredential } from "../../db/repositories/applications.js";

async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}

export async function appsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/apps", {
    preHandler: requireAdmin,
    schema: {
      querystring: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          offset: { type: "integer", minimum: 0, default: 0 },
        },
      },
    },
  }, async (request) => {
    const { limit = 20, offset = 0 } = request.query as { limit?: number; offset?: number };

    const [rows, count] = await Promise.all([
      app.db.query(
        `SELECT id, name, credential_prefix, status, created_at, updated_at
         FROM applications ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
        [limit, offset],
      ),
      app.db.query("SELECT COUNT(*)::int AS total FROM applications"),
    ]);

    return {
      items: rows.rows,
      total: (count.rows[0] as { total: number }).total,
    };
  });

  app.post("/apps", {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: "object",
        required: ["name"],
        additionalProperties: false,
        properties: {
          name: { type: "string", minLength: 1, maxLength: 200 },
        },
      },
    },
  }, async (request, reply) => {
    const { name } = request.body as { name: string };

    const rawCredential = randomBytes(32).toString("base64url");
    const prefix = rawCredential.slice(0, 8);
    const salt = randomBytes(16).toString("hex");
    const credentialHash = await hashCredential(rawCredential, salt);

    const result = await app.db.query(
      `INSERT INTO applications (name, credential_hash, credential_prefix)
       VALUES ($1, $2, $3) RETURNING id, name, credential_prefix, status, created_at`,
      [name, credentialHash, prefix],
    );
    const row = result.rows[0] as { id: string; name: string; credential_prefix: string; status: string; created_at: Date };

    request.log.info({ appId: row.id }, "application created");

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'app.create', 'application', $2)`,
      [admin.sub, row.id],
    );

    return reply.code(201).send({
      id: row.id,
      name: row.name,
      credential: rawCredential,
      credential_prefix: row.credential_prefix,
      created_at: row.created_at,
    });
  });

  app.post("/apps/:id/revoke", {
    preHandler: requireAdmin,
    schema: {
      params: {
        type: "object",
        required: ["id"],
        properties: { id: { type: "string" } },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const result = await app.db.query(
      `UPDATE applications SET status = 'revoked', updated_at = NOW()
       WHERE id = $1 RETURNING id`,
      [id],
    );

    if ((result.rowCount ?? 0) === 0) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Application not found" } });
    }

    const admin = request.adminUser!;
    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action, resource_type, resource_id)
       VALUES ('admin', $1, 'app.revoke', 'application', $2)`,
      [admin.sub, id],
    );

    return reply.send({ ok: true });
  });
}
