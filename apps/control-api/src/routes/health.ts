// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { FastifyInstance } from "fastify";

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health/live", {
    schema: {
      response: {
        200: {
          type: "object",
          additionalProperties: false,
          required: ["status"],
          properties: {
            status: { type: "string", const: "alive" },
          },
        },
      },
    },
  }, async () => ({ status: "alive" }));

  app.get("/health/ready", {
    schema: {
      response: {
        200: {
          type: "object",
          additionalProperties: false,
          required: ["status"],
          properties: {
            status: { type: "string", const: "ready" },
          },
        },
        503: {
          type: "object",
          additionalProperties: false,
          required: ["status"],
          properties: {
            status: { type: "string", const: "unavailable" },
          },
        },
      },
    },
  }, async (_request, reply) => {
    try {
      const client = await app.db.connect();
      try {
        await Promise.race([
          client.query("SELECT 1"),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("DB ping timeout")), 2_000),
          ),
        ]);
      } finally {
        client.release();
      }
      return { status: "ready" };
    } catch {
      return reply.code(503).send({ status: "unavailable" });
    }
  });
}
