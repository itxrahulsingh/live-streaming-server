// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import { authRoutes } from "./auth.js";
import { appsRoutes } from "./apps.js";
import { roomsRoutes } from "./rooms.js";
import { webhooksRoutes } from "./webhooks.js";
import { auditRoutes } from "./audit.js";
import { nodesAdminRoutes } from "./nodes.js";
import { statsRoutes } from "./stats.js";
import { analyticsRoutes } from "./analytics.js";
import { egressRoutes } from "./egress.js";
import { testRoutes } from "./test.js";
import { usageRoutes } from "./usage.js";
import { appWebhookRoutes } from "./app-webhooks.js";
import { recordingsRoutes } from "./recordings.js";
import { subscriptionAdminRoutes } from "./subscriptions.js";
import { clientAdminRoutes } from "./clients.js";

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  // Login endpoint — no JWT required.
  await app.register(authRoutes, { prefix: "/admin/auth" });

  // All remaining admin routes share the same prefix; auth enforced per-route via preHandler.
  await app.register(appsRoutes,        { prefix: "/admin" });
  await app.register(roomsRoutes,       { prefix: "/admin" });
  await app.register(webhooksRoutes,    { prefix: "/admin" });
  await app.register(auditRoutes,       { prefix: "/admin" });
  await app.register(nodesAdminRoutes,  { prefix: "/admin" });
  await app.register(statsRoutes,       { prefix: "/admin" });
  await app.register(analyticsRoutes,   { prefix: "/admin" });
  await app.register(egressRoutes,      { prefix: "/admin" });
  await app.register(testRoutes,        { prefix: "/admin" });
  await app.register(usageRoutes,       { prefix: "/admin" });
  await app.register(appWebhookRoutes,  { prefix: "/admin" });
  await app.register(recordingsRoutes,          { prefix: "/admin" });
  await app.register(subscriptionAdminRoutes,   { prefix: "/admin" });
  await app.register(clientAdminRoutes,         { prefix: "/admin" });
}
