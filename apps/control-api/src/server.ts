// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { runMigrations } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { reconcileWebhookEvents } from "./services/webhook-processor.js";
import { startNodeHealthChecker } from "./services/node-health-checker.js";

const config = loadConfig();

const pool = createPool(config.databaseUrl);
await runMigrations(pool);

const app = await buildApp({ pool });

let shuttingDown = false;

// Reconcile unprocessed webhook events every 2 minutes.
const RECONCILE_INTERVAL_MS = 2 * 60 * 1000;
const nodeHealthTimer = startNodeHealthChecker(pool, app.log);

const reconcileTimer = setInterval(() => {
  if (shuttingDown) return;
  reconcileWebhookEvents(pool, app.log).then(({ processed, failed, deadLettered, total }) => {
    if (total > 0) app.log.info({ processed, failed, deadLettered, total }, "webhook reconciliation complete");
  }).catch(err => {
    app.log.warn({ err }, "webhook reconciliation error");
  });
}, RECONCILE_INTERVAL_MS);
reconcileTimer.unref(); // don't keep the process alive for this alone

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(nodeHealthTimer);
  clearInterval(reconcileTimer);

  app.log.info({ signal }, "shutdown started");

  try {
    await app.close();
    process.exitCode = 0;
  } catch (error) {
    app.log.error({ err: error }, "shutdown failed");
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error({ err: error }, "server startup failed");
  process.exitCode = 1;
}
