// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Fixed-window counter per app credential. Falls back silently when Redis is unavailable.
// Per-app overrides are stored in the applications table and merged over platform defaults.

import type { Redis } from "ioredis";
import type { Pool } from "pg";

export type RateLimitConfig = {
  sessions: { max: number; windowSecs: number };   // POST /sessions
  tokens:   { max: number; windowSecs: number };   // POST /sessions/:id/token
};

// Defaults: 60 session creates / 10 min; 300 token issues / 1 min
export const DEFAULT_RATE_LIMITS: RateLimitConfig = {
  sessions: { max: 60,  windowSecs: 600 },
  tokens:   { max: 300, windowSecs: 60  },
};

export type CheckResult =
  | { allowed: true;  remaining: number; resetAt: number }
  | { allowed: false; remaining: 0;      resetAt: number; retryAfter: number };

// key format: rl:{appId}:{action}:{window-bucket}
function bucketKey(appId: string, action: "sessions" | "tokens", windowSecs: number): string {
  const bucket = Math.floor(Date.now() / 1000 / windowSecs);
  return `rl:${appId}:${action}:${bucket}`;
}

export async function checkRateLimit(
  redis: Redis | null,
  appId: string,
  action: "sessions" | "tokens",
  limits: RateLimitConfig = DEFAULT_RATE_LIMITS,
): Promise<CheckResult> {
  // No Redis → always allow (IP-based global limit is still in effect)
  if (!redis) return { allowed: true, remaining: -1, resetAt: 0 };

  const { max, windowSecs } = limits[action];
  const key = bucketKey(appId, action, windowSecs);
  const windowBucket = Math.floor(Date.now() / 1000 / windowSecs);
  const resetAt = (windowBucket + 1) * windowSecs;

  try {
    const count = await redis.incr(key);
    if (count === 1) {
      // First hit in this window — set TTL so key auto-expires
      await redis.expire(key, windowSecs + 5);
    }
    if (count > max) {
      return { allowed: false, remaining: 0, resetAt, retryAfter: resetAt - Math.floor(Date.now() / 1000) };
    }
    return { allowed: true, remaining: max - count, resetAt };
  } catch {
    // Redis error → fail open to avoid blocking legitimate traffic
    return { allowed: true, remaining: -1, resetAt: 0 };
  }
}

// Load per-app rate limit config from DB, falling back to platform defaults.
export async function getAppRateLimits(
  db: Pool,
  appId: string,
): Promise<RateLimitConfig> {
  try {
    const row = await db.query<{
      rate_limit_sessions_max: number | null;
      rate_limit_sessions_window: number | null;
      rate_limit_tokens_max: number | null;
      rate_limit_tokens_window: number | null;
    }>(
      `SELECT rate_limit_sessions_max, rate_limit_sessions_window,
              rate_limit_tokens_max, rate_limit_tokens_window
       FROM applications WHERE id = $1`,
      [appId],
    );
    if (!row.rows[0]) return DEFAULT_RATE_LIMITS;
    const r = row.rows[0];
    return {
      sessions: {
        max:        r.rate_limit_sessions_max    ?? DEFAULT_RATE_LIMITS.sessions.max,
        windowSecs: r.rate_limit_sessions_window ?? DEFAULT_RATE_LIMITS.sessions.windowSecs,
      },
      tokens: {
        max:        r.rate_limit_tokens_max    ?? DEFAULT_RATE_LIMITS.tokens.max,
        windowSecs: r.rate_limit_tokens_window ?? DEFAULT_RATE_LIMITS.tokens.windowSecs,
      },
    };
  } catch {
    return DEFAULT_RATE_LIMITS;
  }
}

export async function getRateLimitStatus(
  redis: Redis | null,
  appId: string,
  limits: RateLimitConfig = DEFAULT_RATE_LIMITS,
): Promise<{ sessions: { count: number; max: number; resetAt: number }; tokens: { count: number; max: number; resetAt: number } }> {
  if (!redis) {
    return {
      sessions: { count: 0, max: limits.sessions.max, resetAt: 0 },
      tokens:   { count: 0, max: limits.tokens.max,   resetAt: 0 },
    };
  }

  const sessKey = bucketKey(appId, "sessions", limits.sessions.windowSecs);
  const tokKey  = bucketKey(appId, "tokens",   limits.tokens.windowSecs);

  try {
    const [sessCount, tokCount] = await Promise.all([
      redis.get(sessKey),
      redis.get(tokKey),
    ]);
    const sessWindowBucket = Math.floor(Date.now() / 1000 / limits.sessions.windowSecs);
    const tokWindowBucket  = Math.floor(Date.now() / 1000 / limits.tokens.windowSecs);
    return {
      sessions: { count: Number(sessCount ?? 0), max: limits.sessions.max, resetAt: (sessWindowBucket + 1) * limits.sessions.windowSecs },
      tokens:   { count: Number(tokCount  ?? 0), max: limits.tokens.max,   resetAt: (tokWindowBucket  + 1) * limits.tokens.windowSecs  },
    };
  } catch {
    return {
      sessions: { count: 0, max: limits.sessions.max, resetAt: 0 },
      tokens:   { count: 0, max: limits.tokens.max,   resetAt: 0 },
    };
  }
}

export async function resetRateLimits(
  redis: Redis | null,
  appId: string,
  limits: RateLimitConfig = DEFAULT_RATE_LIMITS,
): Promise<void> {
  if (!redis) return;
  const sessKey = bucketKey(appId, "sessions", limits.sessions.windowSecs);
  const tokKey  = bucketKey(appId, "tokens",   limits.tokens.windowSecs);
  await redis.del(sessKey, tokKey).catch(() => { /* ignore */ });
}
