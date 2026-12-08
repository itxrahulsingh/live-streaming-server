// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";
import { clientAuthRoutes } from "./auth.js";
import { clientAppsRoutes } from "./apps.js";
import { clientAccountRoutes } from "./account.js";

export async function clientRoutes(app: FastifyInstance): Promise<void> {
  await app.register(clientAuthRoutes,   { prefix: "/portal/auth" });
  await app.register(clientAppsRoutes,   { prefix: "/portal" });
  await app.register(clientAccountRoutes, { prefix: "/portal" });
}
