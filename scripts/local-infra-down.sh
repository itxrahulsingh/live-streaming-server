#!/usr/bin/env bash
# Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

docker compose --env-file .env -f infrastructure/docker/docker-compose.dev.yml down
