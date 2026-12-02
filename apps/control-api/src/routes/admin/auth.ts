// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import { verifyAdminPassword, updateLastLogin } from "../../db/repositories/admins.js";

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/login", {
    schema: {
      body: {
        type: "object",
        required: ["email", "password"],
        additionalProperties: false,
        properties: {
          email: { type: "string", minLength: 3, maxLength: 320 },
          password: { type: "string", minLength: 1 },
        },
      },
    },
  }, async (request, reply) => {
    const { email, password } = request.body as { email: string; password: string };

    const admin = await verifyAdminPassword(app.db, email, password);
    if (!admin) {
      return reply.code(401).send({ error: { code: "INVALID_CREDENTIALS", message: "Invalid credentials" } });
    }

    await updateLastLogin(app.db, admin.id);

    const expiresAt = new Date(Date.now() + 8 * 3600 * 1000);
    const token = app.jwt.sign({ sub: admin.id, email: admin.email, role: admin.role });

    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action) VALUES ('admin', $1, 'admin.login')`,
      [admin.id],
    );

    return reply.send({ token, expires_at: expiresAt, role: admin.role });
  });
}
