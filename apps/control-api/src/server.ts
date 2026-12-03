// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { runMigrations } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { reconcileWebhookEvents } from "./services/webhook-processor.js";
import { startNodeHealthChecker } from "./services/node-health-checker.js";
import { runSessionCleanup } from "./services/session-cleanup.js";

const config = loadConfig();

const pool = createPool(config.databaseUrl);
await runMigrations(pool);

const app = await buildApp({ pool });

let shuttingDown = false;

// Reconcile unprocessed webhook events every 2 minutes.
const RECONCILE_INTERVAL_MS = 2 * 60 * 1000;
// Clean up stale/orphan sessions every 5 minutes.
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
// Hard deadline for graceful shutdown — force-exit after this.
const SHUTDOWN_TIMEOUT_MS = 15_000;

const nodeHealthTimer = startNodeHealthChecker(pool, app.log);

const reconcileTimer = setInterval(() => {
  if (shuttingDown) return;
  reconcileWebhookEvents(pool, app.log).then(({ processed, failed, deadLettered, total }) => {
    if (total > 0) app.log.info({ processed, failed, deadLettered, total }, "webhook reconciliation complete");
  }).catch(err => {
    app.log.warn({ err }, "webhook reconciliation error");
  });
}, RECONCILE_INTERVAL_MS);
reconcileTimer.unref();

const cleanupTimer = setInterval(() => {
  if (shuttingDown) return;
  runSessionCleanup(pool, app.log).then(({ staleEnded, orphanClosed, psClosed, durationMs }) => {
    if (staleEnded + orphanClosed + psClosed > 0) {
      app.log.info({ staleEnded, orphanClosed, psClosed, durationMs }, "session cleanup complete");
    }
  }).catch(err => {
    app.log.warn({ err }, "session cleanup error");
  });
}, CLEANUP_INTERVAL_MS);
cleanupTimer.unref();

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  app.log.info({ signal }, "shutdown started — draining in-flight requests");

  // Hard deadline: if shutdown takes too long, force-exit so the container
  // orchestrator (Docker / k8s) doesn't have to SIGKILL us.
  const forceExit = setTimeout(() => {
    app.log.error("shutdown timed out — forcing exit");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  // Stop background timers immediately so no new work is started.
  clearInterval(nodeHealthTimer);
  clearInterval(reconcileTimer);
  clearInterval(cleanupTimer);

  try {
    // app.close() stops the HTTP server from accepting new connections and
    // waits for in-flight requests to complete (Fastify's built-in drain).
    await app.close();
    // Pool is closed by the db plugin's onClose hook — but set a short
    // deadline here in case a query is hanging.
    await Promise.race([
      pool.end(),
      new Promise<void>((_, reject) =>
        setTimeout(() => reject(new Error("pool drain timeout")), 5_000),
      ),
    ]);
    app.log.info("shutdown complete");
    clearTimeout(forceExit);
    process.exitCode = 0;
  } catch (error) {
    app.log.error({ err: error }, "shutdown error");
    clearTimeout(forceExit);
    process.exitCode = 1;
  }
}

process.once("SIGINT",  () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

// Catch unhandled promise rejections so they don't silently disappear.
process.on("unhandledRejection", (reason) => {
  app.log.error({ reason }, "unhandled promise rejection");
});

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error({ err: error }, "server startup failed");
  process.exitCode = 1;
}
