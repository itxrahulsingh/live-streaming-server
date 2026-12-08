// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import Fastify, { type FastifyError, type FastifyInstance, type FastifyServerOptions } from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import type { Pool } from "pg";
import { loadConfig } from "./config.js";
import dbPlugin from "./plugins/db.plugin.js";
import jwtPlugin from "./plugins/jwt.plugin.js";
import clientJwtPlugin from "./plugins/client-jwt.plugin.js";
import redisPlugin from "./plugins/redis.plugin.js";
import { healthRoutes } from "./routes/health.js";
import { sessionRoutes } from "./routes/sessions.js";
import { webhookRoutes } from "./routes/webhooks.js";
import { adminRoutes } from "./routes/admin/index.js";
import { clientRoutes } from "./routes/client/index.js";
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
    // Trust the first proxy hop in production (Nginx/Caddy/load-balancer).
    // Set TRUST_PROXY=false to disable, or a specific IP/CIDR to restrict.
    trustProxy: process.env["TRUST_PROXY"] !== "false",
    genReqId: () => crypto.randomUUID(),
  });

  // CORS — allow the admin panel and any trusted origin set via CORS_ORIGINS env var.
  // In production, set CORS_ORIGINS to your actual domain(s).
  const rawOrigins = process.env["CORS_ORIGINS"];
  const origins: (string | RegExp)[] = rawOrigins
    ? rawOrigins.split(",").map(s => s.trim())
    : [/^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
  await app.register(cors, {
    origin: config.nodeEnv === "production" ? origins : origins,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  });

  // OpenAPI spec — available at /docs/json (download) and /docs (Swagger UI).
  // Only client-facing routes are included; admin and internal routes are hidden.
  await app.register(swagger, {
    transformObject(documentObject) {
      const inner = "openapiObject" in documentObject ? documentObject.openapiObject : documentObject.swaggerObject;
      const paths = (inner as Record<string, unknown>)?.["paths"] as Record<string, unknown> | undefined;
      if (paths) {
        for (const url of Object.keys(paths)) {
          if (
            url.startsWith("/admin") ||
            url.startsWith("/internal") ||
            url.startsWith("/webhooks") ||
            url.startsWith("/portal") ||
            url.startsWith("/health")
          ) {
            delete paths[url];
          }
        }
      }
      return inner;
    },
    openapi: {
      openapi: "3.0.3",
      info: {
        title: "Kliff RTC — Client API",
        description: "API for mobile apps and web clients to create sessions and obtain RTC tokens. Authenticate with your app credential in the Authorization header.",
        version: "1.0.0",
        contact: { name: "Kliff RTC Support" },
      },
      servers: [
        { url: "/api/v1", description: "Current version" },
      ],
      components: {
        securitySchemes: {
          AppCredential: {
            type: "http",
            scheme: "bearer",
            description: "Your application credential issued from the admin panel. Format: `Bearer <credential>`",
          },
        },
      },
      tags: [
        { name: "Sessions", description: "Create and manage live sessions" },
        { name: "Tokens",   description: "Issue short-lived RTC access tokens" },
      ],
    },
  });
  await app.register(swaggerUi, {
    routePrefix: "/docs",
    uiConfig: { docExpansion: "list", deepLinking: true },
    staticCSP: false,
  });

  // Cookie parser — must be registered before JWT plugin reads cookies
  await app.register(cookie);

  // Rate limiting — applied globally; session/token endpoints get tighter per-route limits below.
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: "1 minute",
    keyGenerator: (request) => request.ip,
    errorResponseBuilder: (_request, context) => ({
      error: {
        code: "RATE_LIMITED",
        message: `Too many requests — limit is ${context.max} per ${context.after}. Retry after ${context.after}.`,
        retry_after: context.after,
      },
    }),
  });

  await app.register(dbPlugin, { databaseUrl: config.databaseUrl, pool: options.pool });
  await app.register(jwtPlugin);
  await app.register(clientJwtPlugin);
  await app.register(redisPlugin);

  await app.register(healthRoutes);
  await app.register(sessionRoutes, { prefix: "/api/v1" });
  await app.register(webhookRoutes);
  await app.register(adminRoutes);
  await app.register(clientRoutes);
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
