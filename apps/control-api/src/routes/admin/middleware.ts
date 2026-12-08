// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Shared admin middleware — single source of truth, imported by every admin route.

import type { FastifyRequest } from "fastify";

export async function requireAdmin(request: FastifyRequest): Promise<void> {
  request.adminUser = await request.server.verifyAdmin(request);
}
