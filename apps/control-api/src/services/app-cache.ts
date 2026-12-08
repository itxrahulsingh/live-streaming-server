// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// In-process LRU cache for hot credential and feature lookups.
// TTL: 60s for credentials, 120s for features.
// Max entries: 500 apps — well above any realistic tenant count.
// On cache miss the caller falls through to Postgres.
// On app key rotation / status change the cache self-heals within TTL seconds.

type Entry<T> = { value: T; expiresAt: number };

class TtlCache<T> {
  private readonly store = new Map<string, Entry<T>>();
  private readonly maxSize: number;
  private readonly ttlMs: number;

  constructor(maxSize: number, ttlMs: number) {
    this.maxSize = maxSize;
    this.ttlMs   = ttlMs;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) { this.store.delete(key); return undefined; }
    // LRU: re-insert to move to end
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.store.size >= this.maxSize) {
      // Evict oldest entry
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  get size(): number { return this.store.size; }
}

// credential prefix → verified Application (or null sentinel meaning "not found")
export const credentialCache = new TtlCache<import("../db/repositories/applications.js").Application | null>(500, 60_000);

// app id → features row (or null if no override)
export const featureCache = new TtlCache<Record<string, unknown> | null>(500, 120_000);

// app id → rate limit overrides
export const rateLimitCache = new TtlCache<Record<string, unknown> | null>(500, 120_000);

// app id → plan limits (from subscription_plans, null = no active subscription = free defaults)
export const planCache = new TtlCache<Record<string, unknown> | null>(500, 120_000);
