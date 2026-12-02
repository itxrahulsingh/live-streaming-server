# Kliff RTC — common dev tasks
# Usage: make <target>

COMPOSE = docker compose -f infrastructure/docker/docker-compose.dev.yml --env-file .env

.PHONY: up down restart logs ps build seed-admin api-health

up:
	$(COMPOSE) up -d

down:
	$(COMPOSE) down

restart:
	$(COMPOSE) down && $(COMPOSE) up -d

build:
	$(COMPOSE) build

logs:
	$(COMPOSE) logs -f --tail=50

ps:
	$(COMPOSE) ps

## Seed the super-admin user (run after `make up`)
seed-admin:
	node scripts/seed-admin.mjs | docker exec -i kliff-postgres psql -U kliff_rtc -d kliff_rtc

## Quick health check
api-health:
	curl -sf http://localhost:8080/health/ready && echo " ✓ API ready" || echo " ✗ API not ready"
