// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { Pool } from "pg";
import { verifyPassword } from "./crypto.js";

export type AdminUser = {
  id: string;
  email: string;
  passwordHash: string;
  role: "super_admin" | "operator" | "viewer";
  mfaEnabled: boolean;
  status: "active" | "suspended";
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function rowToAdmin(row: Record<string, unknown>): AdminUser {
  return {
    id:           row["id"] as string,
    email:        row["email"] as string,
    passwordHash: row["password_hash"] as string,
    role:         row["role"] as AdminUser["role"],
    mfaEnabled:   row["mfa_enabled"] as boolean,
    status:       row["status"] as AdminUser["status"],
    lastLoginAt:  row["last_login_at"] as Date | null,
    createdAt:    row["created_at"] as Date,
    updatedAt:    row["updated_at"] as Date,
  };
}

export async function findAdminByEmail(pool: Pool, email: string): Promise<AdminUser | null> {
  const result = await pool.query(
    "SELECT * FROM admin_users WHERE email = $1 AND status = 'active'",
    [email],
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToAdmin(row) : null;
}

export async function verifyAdminPassword(pool: Pool, email: string, rawPassword: string): Promise<AdminUser | null> {
  const admin = await findAdminByEmail(pool, email);
  if (!admin) return null;
  const ok = await verifyPassword(rawPassword, admin.passwordHash);
  return ok ? admin : null;
}

export async function updateLastLogin(pool: Pool, id: string): Promise<void> {
  await pool.query(
    "UPDATE admin_users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1",
    [id],
  );
}
