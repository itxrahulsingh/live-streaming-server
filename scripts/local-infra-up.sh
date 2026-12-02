#!/usr/bin/env bash
# Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

command -v docker >/dev/null 2>&1 || {
  echo "Docker is required. Install Docker Engine/Desktop and retry." >&2
  exit 1
}

docker compose version >/dev/null 2>&1 || {
  echo "Docker Compose plugin is required." >&2
  exit 1
}

if [[ ! -f .env ]]; then
  cp .env.example .env
  chmod 600 .env
  echo "Created .env from .env.example. Set unique local secrets before continuing." >&2
fi

docker compose --env-file .env -f infrastructure/docker/docker-compose.dev.yml config >/dev/null
docker compose --env-file .env -f infrastructure/docker/docker-compose.dev.yml up -d
docker compose --env-file .env -f infrastructure/docker/docker-compose.dev.yml ps
