// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Pool } from "pg";
import { credentialCache } from "../../services/app-cache.js";

const scryptAsync = promisify(scrypt);

export type Application = {
  id: string;
  name: string;
  credentialHash: string;
  credentialPrefix: string;
  status: "active" | "suspended" | "revoked";
  createdAt: Date;
  updatedAt: Date;
};

function rowToApplication(row: Record<string, unknown>): Application {
  return {
    id: row["id"] as string,
    name: row["name"] as string,
    credentialHash: row["credential_hash"] as string,
    credentialPrefix: row["credential_prefix"] as string,
    status: row["status"] as Application["status"],
    createdAt: row["created_at"] as Date,
    updatedAt: row["updated_at"] as Date,
  };
}

export async function findByCredentialPrefix(
  pool: Pool,
  prefix: string,
): Promise<Application | null> {
  const result = await pool.query(
    "SELECT * FROM applications WHERE credential_prefix = $1 AND status = 'active'",
    [prefix],
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToApplication(row) : null;
}

export async function hashCredential(
  rawCredential: string,
  salt: string,
): Promise<string> {
  const derived = (await scryptAsync(rawCredential, salt, 64)) as Buffer;
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

export async function verifyCredential(
  pool: Pool,
  rawCredential: string,
): Promise<Application | null> {
  if (rawCredential.length < 8) return null;

  const prefix = rawCredential.slice(0, 8);

  // Cache hit — skips DB lookup + scrypt on warm requests (60s TTL)
  const cached = credentialCache.get(prefix);
  if (cached !== undefined) return cached;

  const app = await findByCredentialPrefix(pool, prefix);
  if (!app) { credentialCache.set(prefix, null); return null; }

  // Stored format: scrypt:<salt>:<hex-hash>
  const parts = app.credentialHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return null;

  const [, salt, storedHex] = parts as [string, string, string];
  const derived = (await scryptAsync(rawCredential, salt, 64)) as Buffer;
  const storedBuf = Buffer.from(storedHex, "hex");

  if (derived.length !== storedBuf.length) return null;
  if (!timingSafeEqual(derived, storedBuf)) return null;

  credentialCache.set(prefix, app);
  return app;
}
