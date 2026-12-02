// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// pg is CommonJS — use a default import and destructure to satisfy ESM interop.
import pg from "pg";
const { Pool } = pg;

export function createPool(databaseUrl: string): pg.Pool {
  return new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: "kliff-rtc-control-api",
  });
}

export async function closePool(pool: pg.Pool): Promise<void> {
  await pool.end();
}
