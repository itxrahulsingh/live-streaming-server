// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// pg is CommonJS — use a default import and destructure to satisfy ESM interop.
import pg from "pg";
const { Pool } = pg;

export function createPool(databaseUrl: string): pg.Pool {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 40,
    min: 4,                         // valid at runtime; @types/pg omits it
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 3_000,
    allowExitOnIdle: false,
    application_name: "kliff-rtc-control-api",
  } as pg.PoolConfig & { min: number });

  // Set a per-query statement timeout on every new connection so a runaway
  // query can never hold a pool slot indefinitely.
  pool.on("connect", (client) => {
    client.query("SET statement_timeout = '10s'").catch(() => {/* non-fatal */});
  });

  return pool;
}

export async function closePool(pool: pg.Pool): Promise<void> {
  await pool.end();
}
