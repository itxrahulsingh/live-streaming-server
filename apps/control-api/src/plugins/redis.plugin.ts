// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { Redis } from "ioredis";

declare module "fastify" {
  interface FastifyInstance {
    redis: Redis | null;
  }
}

export default fp(async function redisPlugin(app: FastifyInstance) {
  const redisUrl = process.env["REDIS_URL"];

  if (!redisUrl) {
    app.log.warn("REDIS_URL not set — per-app rate limits disabled, using IP-only limits");
    app.decorate("redis", null);
    return;
  }

  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    lazyConnect: true,
    enableReadyCheck: false,
  });

  client.on("error", (err: unknown) => {
    app.log.warn({ err }, "Redis connection error — per-app rate limits may not work");
  });

  try {
    await client.connect();
    app.log.info("Redis connected");
  } catch (err) {
    app.log.warn({ err }, "Redis connect failed — per-app rate limits disabled");
    app.decorate("redis", null);
    return;
  }

  app.decorate("redis", client);

  app.addHook("onClose", async () => {
    await client.quit().catch(() => { /* ignore on shutdown */ });
  });
});
