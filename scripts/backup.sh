#!/usr/bin/env bash
# Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
# Daily PostgreSQL backup. Run as the kliff-rtc service account via cron.
set -euo pipefail

COMPOSE_FILE=/opt/kliff-rtc/platform/infrastructure/docker/docker-compose.prod.yml
ENV_FILE=/opt/kliff-rtc/platform/.env.prod
BACKUP_DIR=${BACKUP_DIR:-/backups/kliff-rtc}
RETAIN_DAYS=${RETAIN_DAYS:-30}

mkdir -p "$BACKUP_DIR"

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
OUTFILE="$BACKUP_DIR/kliff-rtc-$TIMESTAMP.sql.gz"

docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" \
  exec -T postgres pg_dump -U kliff_rtc kliff_rtc \
  | gzip > "$OUTFILE"

echo "[$(date -Iseconds)] Backup written: $OUTFILE ($(du -sh "$OUTFILE" | cut -f1))"

# Prune old backups
find "$BACKUP_DIR" -name 'kliff-rtc-*.sql.gz' -mtime +"$RETAIN_DAYS" -delete
echo "[$(date -Iseconds)] Pruned backups older than ${RETAIN_DAYS} days"
