# AI agent workflow

## Files agents must read

- `AGENTS.md` — mandatory repository and safety rules.
- `AI_BUILD_PROMPT.md` — product scope and staged implementation brief.
- `docs/07-implementation-gaps.md` — existing starter limitations.
- `docs/05-security-and-production-checklist.md` — production acceptance requirements.

## Local setup

From repository root:

```bash
cp .env.example .env
```

Set local-only passwords in `.env`, then:

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d postgres redis
cd apps/control-api
npm install
npm run dev
```

Run checks in another terminal:

```bash
cd apps/control-api
npm run typecheck
npm test
npm run build
```

Run the API in Compose instead:

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d --build
```

The initial API scaffold is deliberately small. It is not a completed RTC product. The coding agent must implement the authenticated control APIs, database persistence, LiveKit operations, webhooks, admin integration and production security.

## Agent prompts

Use the complete **Prompt: local development build** section in `AI_BUILD_PROMPT.md` for local work.

Use the complete **Prompt: Hetzner staging build and deployment** section only after choosing a staging host and confirming access. Staging deployment must not touch existing app servers or sites.

## Safe server command sequence

Run these manually on the chosen staging host before an agent changes anything:

```bash
whoami
hostnamectl
lsblk -o NAME,SIZE,TYPE,MOUNTPOINTS
df -hT
free -h
ip -br address
ip route
sudo ss -tulpn
sudo ufw status verbose 2>/dev/null || true
docker --version 2>/dev/null || true
docker compose version 2>/dev/null || true
node --version 2>/dev/null || true
npm --version 2>/dev/null || true
```

Do not paste private keys, passwords, API secrets or full `.env` files into an AI chat. Use environment variables or a secure secret manager.

## Agent invocation

Open the repository root in your coding agent so it can read `AGENTS.md`.

```bash
# Codex CLI
codex
```

```bash
# Claude Code
claude
```

Then paste the appropriate local or staging prompt from `AI_BUILD_PROMPT.md`.
