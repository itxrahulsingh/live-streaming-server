// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { createPool, closePool } from "../db/pool.js";

declare module "fastify" {
  interface FastifyInstance {
    db: Pool;
  }
}

type DbPluginOptions = {
  databaseUrl: string;
  pool?: Pool;
};

export default fp(async function dbPlugin(
  app: FastifyInstance,
  opts: DbPluginOptions,
) {
  const pool = opts.pool ?? createPool(opts.databaseUrl);

  app.decorate("db", pool);

  app.addHook("onClose", async () => {
    await closePool(pool);
  });
});
