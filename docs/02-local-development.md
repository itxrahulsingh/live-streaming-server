# Local development

Requirements:
- Docker Engine/Desktop with Compose plugin
- Node.js 26 LTS + npm (for local typecheck/test only — builds run inside Docker)

## 1. Configure environment

```bash
cp .env.example .env
```

Fill in every `CHANGE_ME` value. Minimum required fields:

| Variable | Notes |
|---|---|
| `DB_PASSWORD` | Any strong local password |
| `REDIS_PASSWORD` | Any strong local password |
| `LIVEKIT_API_KEY` | Any short alphanumeric string, e.g. `devkey` |
| `LIVEKIT_API_SECRET` | At least 32 characters, e.g. `devsecretneedstobeatleast32chars` |
| `TURN_SECRET` | Any strong local secret |
| `API_TOKEN_SECRET` | At least 32 random characters |
| `ADMIN_JWT_SECRET` | At least 32 random characters |

Leave `LIVEKIT_WEBHOOK_SECRET` and `NODE_AGENT_SECRET` blank for now.

Keep `.env` out of Git — it is in `.gitignore`.

## 2. Start the full stack

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d --build
```

Services and ports:

| Service | Port | Purpose |
|---|---|---|
| PostgreSQL | 127.0.0.1:5432 | Database |
| Redis | 127.0.0.1:6379 | Cache / coordination |
| LiveKit | 127.0.0.1:7880 | WebSocket signalling |
| LiveKit | 127.0.0.1:7881 | TCP media fallback |
| LiveKit | 50000–50200/udp | RTC media packets |
| Coturn | 3478 TCP/UDP | TURN relay (host networking) |
| SRS | 127.0.0.1:1935 | RTMP ingest |
| SRS | 127.0.0.1:8935 | HLS playback |
| control-api | 127.0.0.1:8080 | RTC Control API |
| admin-panel | 127.0.0.1:3000 | Admin panel |

## 3. Create the first admin user

The admin panel requires a user in the `admin_users` table. After the stack is up, seed one:

```bash
# Connect to the database
docker compose -f infrastructure/docker/docker-compose.dev.yml exec postgres \
  psql -U kliff_rtc kliff_rtc

# Insert a hashed password — use the seed script below instead of this raw SQL
```

Use the included seed script to generate a properly hashed password:

```bash
cd apps/control-api
node --input-type=module <<'EOF'
import { scrypt } from "node:crypto";
import { promisify } from "node:util";
const scryptAsync = promisify(scrypt);
const raw = "changeme";          // change this
const salt = "devsalt0000000000"; // change this — 16+ chars
const derived = await scryptAsync(raw, salt, 64);
const hash = `scrypt:${salt}:${derived.toString("hex")}`;
console.log("INSERT INTO admin_users (email, password_hash, role) VALUES");
console.log(`  ('admin@example.com', '${hash}', 'super_admin');`);
EOF
```

Run the printed SQL in the PostgreSQL shell.

## 4. Verify the stack

```bash
# Control API liveness
curl http://localhost:8080/health/live

# Control API readiness (checks DB)
curl http://localhost:8080/health/ready

# Admin login
curl -X POST http://localhost:8080/admin/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"changeme"}'
```

Open `http://localhost:3000` for the admin panel.

## 5. Run typecheck and tests locally

```bash
cd apps/control-api
npm install          # first time only
npm run typecheck
npm test
```

## 6. Stop the stack

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml down
```

Add `-v` only if you want to delete local database data. Do not use `-v` as a routine step.

## Notes on physical device testing

For Flutter clients on physical Android/iOS devices to reach LiveKit on your dev machine:

1. Set `NODE_IP` in your `.env` to your machine's LAN IP (e.g. `192.168.1.10`)
2. Update `LIVEKIT_URL` and `LIVEKIT_API_URL` to use that IP
3. Ensure your firewall allows UDP 50000–50200 inbound from the device
4. TURN relay on port 3478 handles restrictive NATs (Coturn uses `network_mode: host`)
