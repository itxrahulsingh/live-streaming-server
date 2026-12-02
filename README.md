# Kliff RTC Platform

A self-hosted, production-grade RTC control plane — a drop-in replacement for Agora — built on LiveKit, Node.js 26 LTS, TypeScript, and Fastify 5. Ships with a full admin panel (Next.js 16), TURN server (Coturn), broadcast ingest (SRS), and a complete Docker Compose stack.

The existing Flutter app and Laravel business backend remain untouched. Laravel stays authoritative for users, wallets, gifts, PK scoring, and business permissions. The Flutter client calls this control API for session tokens, then connects directly to LiveKit.

---

## Stack

| Layer | Technology |
|---|---|
| Control API | Node.js 26 LTS · TypeScript 7 · Fastify 5 |
| Admin Panel | Next.js 16 · React 19 · Turbopack |
| Media server | LiveKit v1.13 (self-hosted) |
| TURN | Coturn 4.19 |
| Broadcast | SRS v8 (RTMP ingest + HLS egress) |
| Database | PostgreSQL 17.5 |
| Cache / pubsub | Redis 8.12 |
| Reverse proxy | Nginx (production) |

---

## Project layout

```
apps/
  control-api/      Node.js control plane (sessions, tokens, webhooks, admin API)
  admin-panel/      Next.js 16 management console
infrastructure/
  docker/           Docker Compose (dev + prod)
  livekit/          LiveKit server config
  nginx/            Nginx reverse proxy + TLS
  srs/              SRS broadcast config
  turn/             Coturn TURN config
docs/               Architecture, deployment, security, Flutter migration runbooks
scripts/            backup.sh, seed-admin.mjs
```

---

## Quick start (Docker)

```bash
# 1. Copy and fill in secrets
cp .env.example .env

# 2. Start the full stack
make up
# or: docker compose -f infrastructure/docker/docker-compose.dev.yml --env-file .env up -d

# 3. Seed the admin user (required after first start or volume wipe)
make seed-admin

# 4. Open the admin panel
open http://localhost:3000
# Login: admin@kliff.local / Admin@Kliff2026!

# 5. Verify the API
make api-health
```

**Default ports**

| Service | Port |
|---|---|
| Control API | 8080 |
| Admin panel | 3000 |
| LiveKit | 7880 (WS), 7881 (TCP media), 50000–50200/UDP |
| PostgreSQL | 5432 |
| Redis | 6379 |
| TURN | 3478 |
| SRS RTMP | 1935 |
| SRS HLS | 8935 |

---

## Admin panel

Navigate to **http://localhost:3000** after `make up && make seed-admin`.

| Credential | Value |
|---|---|
| Email | `admin@kliff.local` |
| Password | `Admin@Kliff2026!` |

> Change these immediately before any production deployment.

---

## Control API

Base URL: `http://localhost:8080`

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /health/live` | None | Liveness probe |
| `GET /health/ready` | None | Readiness probe (DB ping) |
| `POST /admin/auth/login` | None | Admin JWT login |
| `POST /api/v1/sessions` | Bearer app-credential | Create a room session |
| `POST /api/v1/sessions/:id/token` | Bearer app-credential | Issue a LiveKit token |
| `POST /webhooks/livekit` | HMAC webhook secret | LiveKit event delivery |

---

## Environment variables

Copy `.env.example` to `.env` and set all values before starting. See `.env.example` for descriptions. Never commit `.env`.

---

## Production deployment

See `docs/03-hetzner-deployment.md` for the full Hetzner runbook. Key steps:

1. Provision a server with dedicated UDP ports 50000–50200 (no NAT).
2. Set all secrets in the environment — never in source.
3. Use `infrastructure/docker/docker-compose.prod.yml`.
4. Put Nginx in front for TLS termination.
5. Run `make seed-admin` with a strong password.
6. Keep Agora live during canary migration.

---

## Makefile targets

```
make up           Start all containers
make down         Stop all containers
make restart      Full restart
make build        Rebuild images
make logs         Follow all logs
make ps           Container status
make seed-admin   Create / reset the super-admin account
make api-health   Quick API health check
```

---

## AI agent instructions

- `AGENTS.md` — mandatory instructions for coding agents
- `AI_BUILD_PROMPT.md` — staged implementation prompt
- `docs/08-ai-agent-workflow.md` — safe operating procedure
