#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if command -v node >/dev/null 2>&1 && [[ -d apps/control-api/node_modules ]]; then
  echo "Checking control API..."
  (cd apps/control-api && npm run typecheck && npm test && npm run build)
else
  echo "Node.js or control API dependencies missing; API checks skipped."
fi

if command -v docker >/dev/null 2>&1 && [[ -f .env ]]; then
  echo "Checking Compose configuration..."
  docker compose --env-file .env -f infrastructure/docker/docker-compose.dev.yml config >/dev/null
  echo "Compose configuration: OK"
else
  echo ".env or Docker missing; Compose validation skipped."
fi

if [[ -d apps/admin-panel/node_modules ]]; then
  (cd apps/admin-panel && npm run build)
else
  echo "Admin dependencies not installed; frontend build skipped."
fi
