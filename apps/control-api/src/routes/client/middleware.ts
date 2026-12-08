// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import type { FastifyRequest } from "fastify";

export async function requireClient(request: FastifyRequest): Promise<void> {
  request.clientUser = await request.server.verifyClient(request);
}
