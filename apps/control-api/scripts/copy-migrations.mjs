// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Copies SQL migration files from src to dist after tsc build.

import { cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(root, "src", "db", "migrations");
const dest = join(root, "dist", "db", "migrations");

await mkdir(dest, { recursive: true });
await cp(src, dest, { recursive: true });
console.log("Copied migrations to dist/db/migrations");
