#!/usr/bin/env node
// Seed or reset the super-admin user.
// Usage: node scripts/seed-admin.mjs [email] [password]
// Defaults: admin@kliff.local  Admin@Kliff2026!

import { createHash, scrypt, randomBytes } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

const email    = process.argv[2] ?? "admin@kliff.local";
const password = process.argv[3] ?? "Admin@Kliff2026!";

const salt    = randomBytes(16).toString("hex");
const derived = await scryptAsync(password, salt, 64);
const hash    = `scrypt:${salt}:${derived.toString("hex")}`;

// Print the SQL so it can be piped to psql
const sql = `INSERT INTO admin_users (email, password_hash, role)
VALUES ('${email}', '${hash}', 'super_admin')
ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = NOW();`;

process.stdout.write(sql + "\n");
