// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { Pool } from "pg";
import { featureCache, rateLimitCache, planCache } from "../../services/app-cache.js";
import { DEFAULT_RATE_LIMITS, type RateLimitConfig } from "../../services/app-rate-limiter.js";

export type AppFeatures = {
  egress_enabled: boolean;
  allowed_room_types: string[];
  max_participants: number | null;
  token_ttl_max: number;
  webhooks_enabled: boolean;
  screen_share_enabled: boolean;
};

export type PlanLimits = {
  plan_name: string;
  plan_display_name: string;
  max_sessions_per_month: number | null;
  max_participants_per_session: number | null;
  max_recording_minutes_per_month: number | null;
  egress_enabled: boolean;
  hls_enabled: boolean;
};

export const DEFAULT_PLAN_LIMITS: PlanLimits = {
  plan_name: "free",
  plan_display_name: "Free",
  max_sessions_per_month: 100,
  max_participants_per_session: 10,
  max_recording_minutes_per_month: null,
  egress_enabled: false,
  hls_enabled: false,
};

export const DEFAULT_FEATURES: AppFeatures = {
  egress_enabled: true,
  allowed_room_types: ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"],
  max_participants: null,
  token_ttl_max: 7200,
  webhooks_enabled: true,
  screen_share_enabled: true,
};

type AppConfig = {
  features: AppFeatures;
  rateLimits: RateLimitConfig;
  planLimits: PlanLimits;
};

// Single DB round-trip for features, rate limits, and plan limits.
// LEFT JOIN on subscriptions so apps without a plan get free-tier defaults.
// Cached 120s — avoids extra DB hits on every session/token request.
export async function getAppConfig(db: Pool, appId: string): Promise<AppConfig> {
  const cachedF = featureCache.get(appId);
  const cachedR = rateLimitCache.get(appId);
  const cachedP = planCache.get(appId);
  if (cachedF !== undefined && cachedR !== undefined && cachedP !== undefined) {
    return {
      features:   cachedF ? { ...DEFAULT_FEATURES, ...(cachedF as Partial<AppFeatures>) } : DEFAULT_FEATURES,
      rateLimits: cachedR ? (cachedR as RateLimitConfig) : DEFAULT_RATE_LIMITS,
      planLimits: cachedP ? (cachedP as unknown as PlanLimits) : DEFAULT_PLAN_LIMITS,
    };
  }

  const result = await db.query<{
    features: Partial<AppFeatures> | null;
    rate_limit_sessions_max: number | null;
    rate_limit_sessions_window: number | null;
    rate_limit_tokens_max: number | null;
    rate_limit_tokens_window: number | null;
    plan_name: string | null;
    plan_display_name: string | null;
    max_sessions_per_month: number | null;
    max_participants_per_session: number | null;
    max_recording_minutes_per_month: number | null;
    plan_egress_enabled: boolean | null;
    plan_hls_enabled: boolean | null;
  }>(
    `SELECT a.features,
            a.rate_limit_sessions_max, a.rate_limit_sessions_window,
            a.rate_limit_tokens_max,   a.rate_limit_tokens_window,
            p.name                     AS plan_name,
            p.display_name             AS plan_display_name,
            p.max_sessions_per_month,
            p.max_participants_per_session,
            p.max_recording_minutes_per_month,
            p.egress_enabled           AS plan_egress_enabled,
            p.hls_enabled              AS plan_hls_enabled
     FROM applications a
     -- Resolve plan via client subscription (if app owned by a client) OR direct app subscription
     LEFT JOIN app_subscriptions sub
            ON (
              (a.client_id IS NOT NULL AND sub.client_id = a.client_id) OR
              (a.client_id IS NULL     AND sub.app_id = a.id)
            ) AND sub.status IN ('active','trial')
     LEFT JOIN subscription_plans p ON p.id = sub.plan_id
     WHERE a.id = $1
     LIMIT 1`,
    [appId],
  );

  const row = result.rows[0];
  const features: AppFeatures = row ? { ...DEFAULT_FEATURES, ...(row.features ?? {}) } : DEFAULT_FEATURES;
  const rateLimits: RateLimitConfig = row ? {
    sessions: {
      max:        row.rate_limit_sessions_max    ?? DEFAULT_RATE_LIMITS.sessions.max,
      windowSecs: row.rate_limit_sessions_window ?? DEFAULT_RATE_LIMITS.sessions.windowSecs,
    },
    tokens: {
      max:        row.rate_limit_tokens_max    ?? DEFAULT_RATE_LIMITS.tokens.max,
      windowSecs: row.rate_limit_tokens_window ?? DEFAULT_RATE_LIMITS.tokens.windowSecs,
    },
  } : DEFAULT_RATE_LIMITS;

  // If no active subscription row, fall back to free-tier limits
  const planLimits: PlanLimits = (row?.plan_name != null) ? {
    plan_name:                      row.plan_name,
    plan_display_name:              row.plan_display_name ?? row.plan_name,
    max_sessions_per_month:         row.max_sessions_per_month,
    max_participants_per_session:   row.max_participants_per_session,
    max_recording_minutes_per_month: row.max_recording_minutes_per_month,
    egress_enabled:                 row.plan_egress_enabled ?? false,
    hls_enabled:                    row.plan_hls_enabled ?? false,
  } : DEFAULT_PLAN_LIMITS;

  featureCache.set(appId, row?.features ?? null);
  rateLimitCache.set(appId, rateLimits as unknown as Record<string, unknown>);
  planCache.set(appId, planLimits as unknown as Record<string, unknown>);

  return { features, rateLimits, planLimits };
}

// Keep individual getters as thin wrappers for callers that only need one.
export async function getAppFeatures(db: Pool, appId: string): Promise<AppFeatures | null> {
  const { features } = await getAppConfig(db, appId);
  return features;
}

export async function setAppFeatures(db: Pool, appId: string, features: Partial<AppFeatures>): Promise<AppFeatures | null> {
  const result = await db.query(
    `UPDATE applications
     SET features = features || $1::jsonb, updated_at = NOW()
     WHERE id = $2 AND status != 'revoked'
     RETURNING features`,
    [JSON.stringify(features), appId],
  );
  // Invalidate cache on write
  featureCache.invalidate(appId);
  rateLimitCache.invalidate(appId);
  planCache.invalidate(appId);
  if (result.rows.length === 0) return null;
  const raw = result.rows[0] as { features: Partial<AppFeatures> };
  return { ...DEFAULT_FEATURES, ...raw.features };
}

export function checkRoomTypeAllowed(features: AppFeatures, roomType: string): string | null {
  if (!features.allowed_room_types.includes(roomType)) {
    return `Room type "${roomType}" is not enabled for this application. Allowed: ${features.allowed_room_types.join(", ")}`;
  }
  return null;
}
