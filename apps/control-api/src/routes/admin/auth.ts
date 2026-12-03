// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import { verifyAdminPassword, updateLastLogin } from "../../db/repositories/admins.js";
import { loadConfig } from "../../config.js";

const COOKIE_NAME = "kliff_admin_token";
const COOKIE_MAX_AGE = 8 * 3600; // 8 hours in seconds

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const config = loadConfig();
  const isProd = config.nodeEnv === "production";

  app.post("/login", {
    schema: {
      body: {
        type: "object",
        required: ["email", "password"],
        additionalProperties: false,
        properties: {
          email:    { type: "string", minLength: 3, maxLength: 320 },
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

    const expiresAt = new Date(Date.now() + COOKIE_MAX_AGE * 1000);
    const token = app.jwt.sign({ sub: admin.id, email: admin.email, role: admin.role });

    await app.db.query(
      `INSERT INTO audit_events (actor_type, actor_id, action) VALUES ('admin', $1, 'admin.login')`,
      [admin.id],
    );

    // Set httpOnly cookie — the browser stores and sends this automatically.
    // SameSite=Strict prevents CSRF. Secure is enforced in production.
    reply.setCookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure:   isProd,
      sameSite: "strict",
      path:     "/",
      maxAge:   COOKIE_MAX_AGE,
    });

    return reply.send({ ok: true, expires_at: expiresAt, role: admin.role });
  });

  app.post("/logout", async (_request, reply) => {
    reply.clearCookie(COOKIE_NAME, { path: "/" });
    return reply.send({ ok: true });
  });

  // Lightweight session check — returns current admin info if cookie is valid
  app.get("/me", async (request, reply) => {
    try {
      await request.jwtVerify();
      const user = request.user as { sub: string; email: string; role: string };
      return reply.send({ id: user.sub, email: user.email, role: user.role });
    } catch {
      return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Not authenticated" } });
    }
  });
}
