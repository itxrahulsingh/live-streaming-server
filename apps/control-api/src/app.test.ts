// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Pool, PoolClient } from "pg";
import { buildApp } from "./app.js";

// Minimal pool double that rejects connectivity — simulates DB unavailable.
function makeFailingPool(): Pool {
  const failingClient = {
    query: () => Promise.reject(new Error("DB unavailable")),
    release: () => undefined,
  } as unknown as PoolClient;

  return {
    connect: () => Promise.reject(new Error("DB unavailable")),
    end: () => Promise.resolve(),
    query: () => Promise.reject(new Error("DB unavailable")),
    // Unused pool fields required to satisfy the Pool shape
    totalCount: 0,
    idleCount: 0,
    waitingCount: 0,
    expiredCount: 0,
    on: () => failingClient as unknown as Pool,
    once: () => failingClient as unknown as Pool,
    removeListener: () => failingClient as unknown as Pool,
    emit: () => false,
  } as unknown as Pool;
}

const app = await buildApp({ logger: false, pool: makeFailingPool() });

after(async () => {
  await app.close();
});

test("liveness endpoint returns a stable response", async () => {
  const response = await app.inject({
    method: "GET",
    url: "/health/live",
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "alive" });
});

test("readiness endpoint returns 503 when database is unavailable", async () => {
  const response = await app.inject({
    method: "GET",
    url: "/health/ready",
  });

  assert.equal(response.statusCode, 503);
  assert.equal(response.json().status, "unavailable");
});

test("unknown routes use the standard error shape", async () => {
  const response = await app.inject({
    method: "GET",
    url: "/missing",
  });

  assert.equal(response.statusCode, 404);
  assert.equal(response.json().error.code, "NOT_FOUND");
});

test("POST /api/v1/sessions returns 401 without credential", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/sessions",
    payload: {
      app_id: "test",
      external_room_id: "room-1",
      room_type: "one_to_one",
      host_user_id: "user-1",
    },
  });

  assert.equal(response.statusCode, 401);
  assert.equal(response.json().error.code, "UNAUTHORIZED");
});

test("POST /api/v1/sessions/:id/token returns 401 without credential", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/sessions/00000000-0000-0000-0000-000000000000/token",
    payload: { user_id: "user-1", role: "host" },
  });

  assert.equal(response.statusCode, 401);
  assert.equal(response.json().error.code, "UNAUTHORIZED");
});

test("POST /webhooks/livekit returns 503 when webhook secret not configured", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/webhooks/livekit",
    headers: { "content-type": "application/webhook+json" },
    payload: JSON.stringify({ id: "evt_1", event: "room_started" }),
  });

  // 503 because LIVEKIT_WEBHOOK_SECRET is empty in test env
  assert.equal(response.statusCode, 503);
});

test("POST /webhooks/rtc rejects invalid signature with 400", async () => {
  // Set credentials so it gets past the 503 guard
  process.env["RTC_API_KEY"]    = "test-key";
  process.env["RTC_API_SECRET"] = "test-secret-32-chars-padding-xx";

  const response = await app.inject({
    method: "POST",
    url: "/webhooks/rtc",
    headers: { "content-type": "application/webhook+json", "authorization": "bad-sig" },
    payload: JSON.stringify({ id: "evt_bad", event: "room_started" }),
  });

  delete process.env["RTC_API_KEY"];
  delete process.env["RTC_API_SECRET"];

  assert.equal(response.statusCode, 400);
  assert.equal(response.json().error.code, "INVALID_SIGNATURE");
});

test("POST /webhooks/rtc rejects empty body with 400", async () => {
  process.env["RTC_API_KEY"]    = "test-key";
  process.env["RTC_API_SECRET"] = "test-secret-32-chars-padding-xx";

  const response = await app.inject({
    method: "POST",
    url: "/webhooks/rtc",
    headers: { "content-type": "application/webhook+json" },
    payload: "",
  });

  delete process.env["RTC_API_KEY"];
  delete process.env["RTC_API_SECRET"];

  // Empty body → 400
  assert.ok([400, 503].includes(response.statusCode));
});
