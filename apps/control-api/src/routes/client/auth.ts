// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import {
  verifyClientPassword,
  findClientByInviteToken,
  acceptInvite,
  updateClientLastLogin,
} from "../../db/repositories/clients.js";
import { requireClient } from "./middleware.js";

const COOKIE = "kliff_client_token";
const COOKIE_MAX_AGE = 24 * 3600;

export async function clientAuthRoutes(app: FastifyInstance): Promise<void> {
  // POST /portal/auth/login
  app.post("/login", {
    schema: {
      body: {
        type: "object", required: ["email", "password"], additionalProperties: false,
        properties: {
          email:    { type: "string", minLength: 3, maxLength: 320 },
          password: { type: "string", minLength: 1 },
        },
      },
    },
  }, async (request, reply) => {
    const { email, password } = request.body as { email: string; password: string };
    const client = await verifyClientPassword(app.db, email, password);
    if (!client) return reply.code(401).send({ error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" } });

    await updateClientLastLogin(app.db, client.id);
    const token = app.signClientToken({ sub: client.id, email: client.email, name: client.name });

    reply.setCookie(COOKIE, token, {
      httpOnly: true, secure: process.env["NODE_ENV"] === "production",
      sameSite: "strict", path: "/", maxAge: COOKIE_MAX_AGE,
    });
    return reply.send({ ok: true, name: client.name, email: client.email });
  });

  // POST /portal/auth/logout
  app.post("/logout", async (_req, reply) => {
    reply.clearCookie(COOKIE, { path: "/" });
    return reply.send({ ok: true });
  });

  // GET /portal/auth/me
  app.get("/me", { preHandler: requireClient }, async (request, reply) => {
    const u = request.clientUser!;
    // Also fetch plan info for the portal header
    const r = await app.db.query(
      `SELECT c.id, c.name, c.email, c.company, c.status,
              p.display_name AS plan_display_name, p.name AS plan_name,
              p.max_sessions_per_month, p.max_participants_per_session,
              p.max_recording_minutes_per_month, p.egress_enabled, p.hls_enabled,
              p.max_apps, sub.status AS subscription_status,
              sub.current_period_end, sub.trial_ends_at
       FROM clients c
       LEFT JOIN app_subscriptions sub ON sub.client_id = c.id AND sub.status IN ('active','trial')
       LEFT JOIN subscription_plans p ON p.id = sub.plan_id
       WHERE c.id = $1`,
      [u.sub],
    );
    if (!r.rows.length) return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Session invalid" } });
    return reply.send(r.rows[0]);
  });

  // POST /portal/auth/accept-invite  — set password from invite token
  app.post("/accept-invite", {
    schema: {
      body: {
        type: "object", required: ["token", "password"], additionalProperties: false,
        properties: {
          token:    { type: "string" },
          password: { type: "string", minLength: 8, maxLength: 128 },
        },
      },
    },
  }, async (request, reply) => {
    const { token, password } = request.body as { token: string; password: string };
    // Validate invite token is valid before accepting
    const existing = await findClientByInviteToken(app.db, token);
    if (!existing) return reply.code(400).send({ error: { code: "INVALID_TOKEN", message: "Invite link is invalid or has expired" } });

    const client = await acceptInvite(app.db, token, password);
    if (!client) return reply.code(400).send({ error: { code: "INVALID_TOKEN", message: "Invite link is invalid or has expired" } });

    const jwt = app.signClientToken({ sub: client.id, email: client.email, name: client.name });
    reply.setCookie(COOKIE, jwt, {
      httpOnly: true, secure: process.env["NODE_ENV"] === "production",
      sameSite: "strict", path: "/", maxAge: COOKIE_MAX_AGE,
    });
    return reply.send({ ok: true, name: client.name, email: client.email });
  });

  // GET /portal/auth/invite-info/:token — check if token valid, return name/email (no auth)
  app.get("/invite-info/:token", {
    schema: { params: { type: "object", required: ["token"], properties: { token: { type: "string" } } } },
  }, async (request, reply) => {
    const { token } = request.params as { token: string };
    const client = await findClientByInviteToken(app.db, token);
    if (!client) return reply.code(404).send({ error: { code: "INVALID_TOKEN", message: "Invite link is invalid or has expired" } });
    return reply.send({ name: client.name, email: client.email, company: client.company });
  });
}
