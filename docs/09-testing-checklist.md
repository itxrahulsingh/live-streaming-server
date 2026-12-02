# Testing checklist

Run each section in order. Do not mark a step done until you have observed the expected output.

## 1. Local build verification

```bash
cd apps/control-api
npm install
npm run typecheck        # must exit 0 with no errors
npm test                 # must show: pass 6, fail 0
npm run build            # must exit 0; dist/ and dist/db/migrations/ must exist
```

```bash
cd apps/admin-panel
npm install
npm run build            # must exit 0; .next/ must exist
```

---

## 2. Local Docker stack

```bash
cp .env.example .env
# Edit .env — fill LIVEKIT_API_KEY=devkey, LIVEKIT_API_SECRET=devsecretneedstobeatleast32chars
# and all CHANGE_ME values

docker compose -f infrastructure/docker/docker-compose.dev.yml up -d --build
docker compose -f infrastructure/docker/docker-compose.dev.yml ps
# All services should show status: healthy or running (not restarting)
```

---

## 3. Control API health

```bash
# Liveness
curl -s http://localhost:8080/health/live
# Expected: {"status":"alive"}

# Readiness (checks DB)
curl -s http://localhost:8080/health/ready
# Expected: {"status":"ready"}
```

---

## 4. Admin user setup

```bash
# Generate password hash
cd apps/control-api
node --input-type=module <<'EOF'
import { scrypt } from "node:crypto";
import { promisify } from "node:util";
const scryptAsync = promisify(scrypt);
const raw = "admin1234";
const salt = "kliffrtcdevsalt0";
const derived = await scryptAsync(raw, salt, 64);
console.log(`scrypt:${salt}:${derived.toString("hex")}`);
EOF

# Insert admin user (replace HASH with the output above)
docker compose -f infrastructure/docker/docker-compose.dev.yml exec postgres \
  psql -U kliff_rtc kliff_rtc -c \
  "INSERT INTO admin_users (email, password_hash, role) VALUES ('admin@example.com', 'HASH', 'super_admin');"
```

---

## 5. Admin API

```bash
# Login
TOKEN=$(curl -s -X POST http://localhost:8080/admin/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin1234"}' \
  | jq -r .token)
echo "Token: $TOKEN"
# Expected: a JWT string

# List apps (empty)
curl -s http://localhost:8080/admin/apps \
  -H "Authorization: Bearer $TOKEN" | jq
# Expected: {"items":[],"total":0}

# Create an application
curl -s -X POST http://localhost:8080/admin/apps \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Test App"}' | jq
# Expected: id, name, credential (save this!), credential_prefix, created_at

# List nodes
curl -s http://localhost:8080/admin/nodes \
  -H "Authorization: Bearer $TOKEN" | jq
# Expected: {"nodes":[]}

# Auth failure
curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/admin/apps
# Expected: 401
```

---

## 6. Session API

```bash
# Use the credential from step 5 and the app_id
APP_CRED="<credential from step 5>"
APP_ID="<id from step 5>"

# Create a session
SESSION=$(curl -s -X POST http://localhost:8080/api/v1/sessions \
  -H "Authorization: Bearer $APP_CRED" \
  -H 'Content-Type: application/json' \
  -d "{\"app_id\":\"$APP_ID\",\"external_room_id\":\"room-1\",\"room_type\":\"one_to_one\",\"host_user_id\":\"user-1\"}" \
  | jq -r .session_id)
echo "Session: $SESSION"
# Expected: a UUID

# Issue a token
curl -s -X POST "http://localhost:8080/api/v1/sessions/$SESSION/token" \
  -H "Authorization: Bearer $APP_CRED" \
  -H 'Content-Type: application/json' \
  -d '{"user_id":"user-1","role":"host","display_name":"Alice"}' | jq
# Expected: token (JWT), livekit_url, expires_at

# Verify room appears in admin
curl -s "http://localhost:8080/admin/rooms?status=pending" \
  -H "Authorization: Bearer $TOKEN" | jq
```

---

## 7. Admin panel (browser)

1. Open `http://localhost:3000`
2. Should redirect to `/login`
3. Log in with `admin@example.com` / `admin1234`
4. Dashboard should show: 0 active rooms, 1 app, 0 pending webhooks
5. Rooms page should list the pending session from step 6
6. Click Terminate — session status should change to `ended`
7. Apps page should show "Test App" with its prefix
8. Nodes page should show empty (no heartbeats yet)
9. Sign out — should return to login page

---

## 8. LiveKit connectivity

```bash
# Check LiveKit is running
curl -s http://localhost:7880/
# Expected: some LiveKit response (or 404 — it's a WS server)

docker compose -f infrastructure/docker/docker-compose.dev.yml logs livekit | tail -20
# Expected: "starting LiveKit server" and no crash loops
```

Use the token from step 6 with a LiveKit client (livekit-cli or the Flutter app) to verify WebSocket connection and media track publishing.

```bash
# livekit-cli room list (if installed)
lk room list --url ws://localhost:7880 --api-key devkey --api-secret devsecretneedstobeatleast32chars
```

---

## 9. TURN relay

```bash
# Check Coturn is listening
nc -z -u localhost 3478 && echo "TURN UDP: OK"

# From a different network (e.g. mobile hotspot) test ICE via TURN
# using turnutils_uclient if installed:
# turnutils_uclient -T -p 3478 -u <user> -w <secret-derived-cred> localhost
```

---

## 10. Webhook delivery

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml logs control-api | grep webhook
# After LiveKit creates/ends a room, should see: "webhook processed" entries

# Check persisted events
curl -s "http://localhost:8080/admin/webhooks" \
  -H "Authorization: Bearer $TOKEN" | jq
```

---

## Production smoke test (after Hetzner deploy)

```bash
# API health
curl -s https://api.REPLACE_DOMAIN/health/ready
# Expected: {"status":"ready"}

# TLS grade
curl -I https://api.REPLACE_DOMAIN/health/live
# Expected: HTTP/2 200, Strict-Transport-Security header present

# Admin panel loads
curl -s -o /dev/null -w "%{http_code}" https://admin.REPLACE_DOMAIN
# Expected: 200

# Webhook endpoint reachable
curl -s -o /dev/null -w "%{http_code}" -X POST https://api.REPLACE_DOMAIN/webhooks/livekit \
  -H 'Content-Type: application/webhook+json' -d '{}'
# Expected: 400 (bad signature — proves the route is live)
```
