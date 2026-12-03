#!/usr/bin/env node
// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
//
// One-shot script to create the first admin user (or reset a password).
// Run once on the production server after first deploy:
//
//   docker compose -f docker-compose.prod.yml --env-file .env.prod \
//     run --rm control-api \
//     node --import tsx/esm scripts/create-admin.ts \
//       --email admin@yourcompany.com --password "ChangeMe123!" --role super_admin
//
// Or locally against a running DB:
//   DATABASE_URL=postgres://kliff_rtc:pass@localhost:5432/kliff_rtc \
//     npx tsx scripts/create-admin.ts --email admin@example.com --password secret

import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { Pool } from "pg";

const scryptAsync = promisify(scrypt);

function usage(): never {
  console.error(`
Usage:
  create-admin.ts --email <email> --password <password> [--role super_admin|operator|viewer]

Env:
  DATABASE_URL  postgres connection string (required)
`);
  process.exit(1);
}

function parseArgs(): { email: string; password: string; role: string } {
  const args = process.argv.slice(2);
  const get = (flag: string): string | undefined => {
    const i = args.indexOf(flag);
    return i !== -1 ? args[i + 1] : undefined;
  };
  const email    = get("--email");
  const password = get("--password");
  const role     = get("--role") ?? "super_admin";
  if (!email || !password) usage();
  if (!["super_admin", "operator", "viewer"].includes(role)) {
    console.error(`Invalid role: ${role}`);
    usage();
  }
  return { email: email!, password: password!, role };
}

async function hashPassword(raw: string): Promise<string> {
  const salt    = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(raw, salt, 64)) as Buffer;
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

async function main() {
  const { email, password, role } = parseArgs();

  const url = process.env["DATABASE_URL"];
  if (!url) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url, max: 1 });

  try {
    await pool.query("SELECT 1"); // verify connection
  } catch (e) {
    console.error("Cannot connect to database:", (e as Error).message);
    process.exit(1);
  }

  const hash = await hashPassword(password);

  const existing = await pool.query(
    "SELECT id FROM admin_users WHERE email = $1",
    [email],
  );

  if (existing.rows.length > 0) {
    // Update password and re-activate if suspended
    await pool.query(
      `UPDATE admin_users
         SET password_hash = $1, status = 'active', role = $2, updated_at = NOW()
       WHERE email = $3`,
      [hash, role, email],
    );
    console.log(`\n✓ Updated existing admin: ${email} (role: ${role})\n`);
  } else {
    await pool.query(
      `INSERT INTO admin_users (email, password_hash, role, status)
       VALUES ($1, $2, $3, 'active')`,
      [email, hash, role],
    );
    console.log(`\n✓ Created admin user: ${email} (role: ${role})\n`);
  }

  await pool.end();
}

main().catch(e => {
  console.error("Error:", (e as Error).message);
  process.exit(1);
});
