// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// pg is CommonJS — use a default import and destructure to satisfy ESM interop.
import pg from "pg";
const { Pool } = pg;

export function createPool(databaseUrl: string): pg.Pool {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: "kliff-rtc-control-api",
  });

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
