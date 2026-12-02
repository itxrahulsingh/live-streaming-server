# Hetzner staging and production deployment

Do not run any step here against a production host without reading the full section first.
Never deploy to production without operator sign-off.

## Target architecture

```
Internet
  │
  ├─ HTTPS :443 ──► Nginx (on host) ──► control-api :8080 (Docker)
  │                                 └──► admin-panel :3000 (Docker)
  │
  ├─ WSS :7880 ──► LiveKit (host networking, Docker or binary)
  ├─ TCP :7881 ──► LiveKit (RTC TCP fallback)
  ├─ UDP 50000-60000 ──► LiveKit (RTC media)
  │
  ├─ TURN :3478 UDP/TCP ──► Coturn (host networking)
  └─ TURN :5349 TLS  ──► Coturn
```

PostgreSQL and Redis are on the Docker internal network only. No ports are exposed publicly.

## 1. Prepare the host

```bash
# Update and install dependencies
apt-get update && apt-get upgrade -y
apt-get install -y docker.io docker-compose-plugin nginx certbot python3-certbot-nginx ufw

# Create a dedicated service account
useradd -r -m -d /opt/kliff-rtc kliff-rtc
usermod -aG docker kliff-rtc

# Clone the repo
git clone https://github.com/kliff-technologies/kliff-rtc-platform.git /opt/kliff-rtc/platform
chown -R kliff-rtc:kliff-rtc /opt/kliff-rtc
```

## 2. Firewall rules

```bash
ufw default deny incoming
ufw allow ssh
ufw allow 80/tcp      # HTTP (certbot / redirect)
ufw allow 443/tcp     # HTTPS
ufw allow 7880/tcp    # LiveKit WebSocket
ufw allow 7881/tcp    # LiveKit TCP media
ufw allow 3478/tcp    # TURN
ufw allow 3478/udp    # TURN
ufw allow 5349/tcp    # TURN TLS
ufw allow 50000:60000/udp  # LiveKit media UDP
ufw allow 49152:65535/udp  # Coturn relay UDP
ufw enable
```

## 3. TLS certificates

```bash
# Obtain certs for all domains before configuring Nginx
certbot certonly --standalone \
  -d api.REPLACE_DOMAIN \
  -d admin.REPLACE_DOMAIN \
  -d livekit.REPLACE_DOMAIN \
  -d turn.REPLACE_DOMAIN
```

## 4. Nginx

```bash
cp /opt/kliff-rtc/platform/infrastructure/nginx/nginx.conf \
   /etc/nginx/sites-available/kliff-rtc

# Edit and replace all REPLACE_* placeholders
nano /etc/nginx/sites-available/kliff-rtc

ln -s /etc/nginx/sites-available/kliff-rtc /etc/nginx/sites-enabled/kliff-rtc
nginx -t && systemctl reload nginx
```

## 5. Environment secrets

```bash
cp /opt/kliff-rtc/platform/.env.prod.example /opt/kliff-rtc/platform/.env.prod
chmod 600 /opt/kliff-rtc/platform/.env.prod
# Edit with real values — never commit this file
nano /opt/kliff-rtc/platform/.env.prod
```

## 6. Build and push Docker images

Run from your CI pipeline or local machine (not on the Hetzner host):

```bash
# Control API
docker build -t ghcr.io/kliff-technologies/rtc-control-api:1.0.0 \
  apps/control-api/
docker push ghcr.io/kliff-technologies/rtc-control-api:1.0.0

# Admin panel
docker build -t ghcr.io/kliff-technologies/rtc-admin-panel:1.0.0 \
  apps/admin-panel/
docker push ghcr.io/kliff-technologies/rtc-admin-panel:1.0.0
```

## 7. Deploy the stack

```bash
cd /opt/kliff-rtc/platform

# Pull images and start (as the kliff-rtc service account)
sudo -u kliff-rtc \
  docker compose \
    -f infrastructure/docker/docker-compose.prod.yml \
    --env-file .env.prod \
    up -d

# Verify
docker compose -f infrastructure/docker/docker-compose.prod.yml ps
curl -s https://api.REPLACE_DOMAIN/health/ready
```

## 8. LiveKit server

LiveKit must run with host networking so UDP media packets reach clients with the correct source IP.

```bash
# Install LiveKit binary (or use the Docker image with --network=host)
curl -sSL https://github.com/livekit/livekit/releases/download/v1.8.2/livekit_1.8.2_linux_amd64.tar.gz \
  | tar xz -C /usr/local/bin livekit-server

cp /opt/kliff-rtc/platform/infrastructure/livekit/livekit.prod.yaml.example \
   /etc/livekit/livekit.yaml
# Edit and replace all REPLACE_* placeholders
nano /etc/livekit/livekit.yaml
```

Systemd unit `/etc/systemd/system/livekit.service`:

```ini
[Unit]
Description=LiveKit SFU
After=network.target

[Service]
User=livekit
Group=livekit
ExecStart=/usr/local/bin/livekit-server --config /etc/livekit/livekit.yaml
Environment=LIVEKIT_KEYS="REPLACE_API_KEY: REPLACE_API_SECRET"
Environment=LIVEKIT_REDIS_PASSWORD=REPLACE_REDIS_PASSWORD
Restart=always
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload
systemctl enable --now livekit
systemctl status livekit
```

## 9. Coturn

```bash
cp /opt/kliff-rtc/platform/infrastructure/turn/turnserver.prod.conf.example \
   /etc/coturn/turnserver.conf
# Edit REPLACE_* placeholders
nano /etc/coturn/turnserver.conf

systemctl enable --now coturn
systemctl status coturn
```

## 10. Create first admin user

```bash
# On the Hetzner host, with the prod stack running
docker compose -f /opt/kliff-rtc/platform/infrastructure/docker/docker-compose.prod.yml \
  --env-file /opt/kliff-rtc/platform/.env.prod \
  exec postgres psql -U kliff_rtc kliff_rtc

# Generate hash first (run on any machine with Node 26):
node --input-type=module <<'EOF'
import { scrypt, randomBytes } from "node:crypto";
import { promisify } from "node:util";
const scryptAsync = promisify(scrypt);
const raw = process.env.ADMIN_PASS ?? "changeme";
const salt = randomBytes(16).toString("hex");
const derived = await scryptAsync(raw, salt, 64);
console.log(`scrypt:${salt}:${derived.toString("hex")}`);
EOF

# Then in psql:
# INSERT INTO admin_users (email, password_hash, role)
# VALUES ('admin@kliff.app', '<hash>', 'super_admin');
```

## 11. Smoke test

See `docs/09-testing-checklist.md` — Production smoke test section.

## Rollback

```bash
# Roll back to the previous image tag
IMAGE_TAG=0.9.0 docker compose \
  -f infrastructure/docker/docker-compose.prod.yml \
  --env-file .env.prod \
  up -d control-api admin-panel
```

## Backups

```bash
# PostgreSQL — run daily via cron as kliff-rtc user
docker compose -f infrastructure/docker/docker-compose.prod.yml \
  --env-file .env.prod \
  exec -T postgres \
  pg_dump -U kliff_rtc kliff_rtc | gzip > /backups/kliff-rtc-$(date +%Y%m%d).sql.gz

# Retain 30 days
find /backups -name 'kliff-rtc-*.sql.gz' -mtime +30 -delete
```

Add a cron entry for the kliff-rtc user:

```
0 2 * * * /opt/kliff-rtc/scripts/backup.sh >> /var/log/kliff-rtc-backup.log 2>&1
```
