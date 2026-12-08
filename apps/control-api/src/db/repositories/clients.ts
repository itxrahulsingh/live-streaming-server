// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { hashPassword, verifyPassword } from "./crypto.js";

export type Client = {
  id: string;
  email: string;
  name: string;
  company: string | null;
  status: "invited" | "active" | "suspended";
  inviteToken: string | null;
  inviteExpiresAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function rowToClient(row: Record<string, unknown>): Client {
  return {
    id:              row["id"] as string,
    email:           row["email"] as string,
    name:            row["name"] as string,
    company:         row["company"] as string | null,
    status:          row["status"] as Client["status"],
    inviteToken:     row["invite_token"] as string | null,
    inviteExpiresAt: row["invite_expires_at"] as Date | null,
    lastLoginAt:     row["last_login_at"] as Date | null,
    createdAt:       row["created_at"] as Date,
    updatedAt:       row["updated_at"] as Date,
  };
}

export async function findClientByEmail(pool: Pool, email: string): Promise<Client | null> {
  const r = await pool.query("SELECT * FROM clients WHERE email = $1", [email]);
  const row = r.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToClient(row) : null;
}

export async function findClientById(pool: Pool, id: string): Promise<Client | null> {
  const r = await pool.query("SELECT * FROM clients WHERE id = $1", [id]);
  const row = r.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToClient(row) : null;
}

export async function findClientByInviteToken(pool: Pool, token: string): Promise<Client | null> {
  const r = await pool.query(
    "SELECT * FROM clients WHERE invite_token = $1 AND invite_expires_at > NOW()",
    [token],
  );
  const row = r.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToClient(row) : null;
}

export async function verifyClientPassword(pool: Pool, email: string, raw: string): Promise<Client | null> {
  const r = await pool.query(
    "SELECT * FROM clients WHERE email = $1 AND status = 'active' AND password_hash IS NOT NULL",
    [email],
  );
  const row = r.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const ok = await verifyPassword(raw, row["password_hash"] as string);
  return ok ? rowToClient(row) : null;
}

export async function createInvite(
  pool: Pool,
  data: { email: string; name: string; company?: string },
): Promise<Client> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000); // 7 days
  const r = await pool.query(
    `INSERT INTO clients (email, name, company, status, invite_token, invite_expires_at)
     VALUES ($1, $2, $3, 'invited', $4, $5)
     RETURNING *`,
    [data.email, data.name, data.company ?? null, token, expiresAt],
  );
  return rowToClient(r.rows[0] as Record<string, unknown>);
}

export async function acceptInvite(pool: Pool, token: string, rawPassword: string): Promise<Client | null> {
  const client = await findClientByInviteToken(pool, token);
  if (!client) return null;
  const hash = await hashPassword(rawPassword);
  const r = await pool.query(
    `UPDATE clients
     SET password_hash = $1, status = 'active',
         invite_token = NULL, invite_expires_at = NULL, updated_at = NOW()
     WHERE id = $2 RETURNING *`,
    [hash, client.id],
  );
  return rowToClient(r.rows[0] as Record<string, unknown>);
}

export async function updateClientLastLogin(pool: Pool, id: string): Promise<void> {
  await pool.query(
    "UPDATE clients SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1",
    [id],
  );
}

export async function listClients(
  pool: Pool,
  opts: { limit: number; offset: number; q?: string; status?: string },
): Promise<{ items: (Client & { plan_display_name: string | null; app_count: number })[]; total: number; stats: { total: number; active: number; invited: number; suspended: number } }> {
  const filters: string[] = [];
  const countParams: unknown[] = [];
  if (opts.status) { countParams.push(opts.status); filters.push(`c.status = $${countParams.length}`); }
  if (opts.q?.trim()) { countParams.push(`%${opts.q.trim().toLowerCase()}%`); filters.push(`(LOWER(c.name) LIKE $${countParams.length} OR LOWER(c.email) LIKE $${countParams.length} OR LOWER(COALESCE(c.company,'')) LIKE $${countParams.length})`); }
  const where = filters.length ? "WHERE " + filters.join(" AND ") : "";
  const listParams = [opts.limit, opts.offset, ...countParams];

  const [rows, count, statsRow] = await Promise.all([
    pool.query(
      `SELECT c.*, p.display_name AS plan_display_name,
              COUNT(a.id)::int AS app_count
       FROM clients c
       LEFT JOIN app_subscriptions sub ON sub.client_id = c.id AND sub.status IN ('active','trial')
       LEFT JOIN subscription_plans p ON p.id = sub.plan_id
       LEFT JOIN applications a ON a.client_id = c.id AND a.status != 'revoked'
       ${where}
       GROUP BY c.id, p.display_name
       ORDER BY c.created_at DESC LIMIT $1 OFFSET $2`,
      listParams,
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM clients c ${where}`, countParams),
    pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'active')::int   AS active,
              COUNT(*) FILTER (WHERE status = 'invited')::int  AS invited,
              COUNT(*) FILTER (WHERE status = 'suspended')::int AS suspended
       FROM clients`,
    ),
  ]);

  const s = statsRow.rows[0] as { total: number; active: number; invited: number; suspended: number };
  return {
    items: rows.rows as (Client & { plan_display_name: string | null; app_count: number })[],
    total: (count.rows[0] as { total: number }).total,
    stats: s,
  };
}
