// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import { authRoutes } from "./auth.js";
import { appsRoutes } from "./apps.js";
import { roomsRoutes } from "./rooms.js";
import { webhooksRoutes } from "./webhooks.js";
import { auditRoutes } from "./audit.js";
import { nodesAdminRoutes } from "./nodes.js";

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  // Login endpoint — no JWT required.
  await app.register(authRoutes, { prefix: "/admin/auth" });

  // All remaining admin routes share the same prefix; auth enforced per-route via preHandler.
  await app.register(appsRoutes, { prefix: "/admin" });
  await app.register(roomsRoutes, { prefix: "/admin" });
  await app.register(webhooksRoutes, { prefix: "/admin" });
  await app.register(auditRoutes, { prefix: "/admin" });
  await app.register(nodesAdminRoutes, { prefix: "/admin" });
}
