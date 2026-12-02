// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import Fastify, { type FastifyError, type FastifyInstance, type FastifyServerOptions } from "fastify";
import cors from "@fastify/cors";
import type { Pool } from "pg";
import { loadConfig } from "./config.js";
import dbPlugin from "./plugins/db.plugin.js";
import jwtPlugin from "./plugins/jwt.plugin.js";
import { healthRoutes } from "./routes/health.js";
import { sessionRoutes } from "./routes/sessions.js";
import { webhookRoutes } from "./routes/webhooks.js";
import { adminRoutes } from "./routes/admin/index.js";
import { nodeRoutes } from "./routes/internal/nodes.js";

type BuildAppOptions = {
  logger?: FastifyServerOptions["logger"];
  pool: Pool;
};

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const config = loadConfig();
  const app = Fastify({
    logger: options.logger ?? {
      level: config.logLevel,
      redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers.x-api-key",
      ],
    },
    bodyLimit: 1_048_576,
    requestTimeout: 30_000,
    connectionTimeout: 5_000,
    routerOptions: { maxParamLength: 200 },
    trustProxy: false,
    genReqId: () => crypto.randomUUID(),
  });

  // CORS — allow the admin panel and any trusted origin set via CORS_ORIGINS env var.
  // In production, set CORS_ORIGINS to your actual domain(s).
  const rawOrigins = process.env["CORS_ORIGINS"];
  const origins: (string | RegExp)[] = rawOrigins
    ? rawOrigins.split(",").map(s => s.trim())
    : [/^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
  await app.register(cors, {
    origin: config.nodeEnv === "production" ? origins : true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  });

  await app.register(dbPlugin, { databaseUrl: config.databaseUrl, pool: options.pool });
  await app.register(jwtPlugin);

  await app.register(healthRoutes);
  await app.register(sessionRoutes, { prefix: "/api/v1" });
  await app.register(webhookRoutes);
  await app.register(adminRoutes);
  await app.register(nodeRoutes);

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found",
      },
    });
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ err: error }, "request failed");

    if (error.validation) {
      return reply.code(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "The request could not be validated",
        },
      });
    }

    return reply.code(500).send({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred",
      },
    });
  });

  return app;
}
