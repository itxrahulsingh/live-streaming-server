# Master prompt — build Kliff RTC

Read `AGENTS.md` completely. Its rules are mandatory.

## Project objective

You are the senior engineer responsible for completing the self-hosted Kliff RTC platform for Kliff Technologies.

Replace Agora's media functionality while preserving the existing Flutter application and Laravel business backend. The RTC platform must operate and deploy independently.

## Fixed technology stack

- RTC Control API: Node.js 26 LTS + TypeScript + Fastify 5.
- LiveKit backend operations: official `livekit-server-sdk` JavaScript SDK.
- Admin panel: Next.js + TypeScript, deployed separately.
- Interactive media: self-hosted LiveKit SFU.
- NAT traversal: self-hosted TURN.
- Large passive audiences: self-hosted broadcast bridge/origin using SRS and FFmpeg where justified, HLS/LL-HLS and a separately designed edge delivery layer.
- Data: PostgreSQL with a small pooled connection footprint; Redis only for distributed coordination/cache/queue needs.
- Observability: Prometheus, Grafana, Loki or equivalent.
- Hosting: Hetzner dedicated servers.
- Existing client: Flutter; keep the existing application UI and business workflows.
- Existing business backend: Laravel; keep it as the source of truth and integrate server-to-server.

Use the Node.js LTS release, not Alpha or Current. At the time this starter was prepared, Node 26.13.1 was the current LTS patch. Check official release pages before updating. Fastify and LiveKit SDK versions are pinned in the API package manifest; check for security updates before production upgrades.

## Important architecture boundary

The current Laravel backend is independent from this RTC platform. It calls the Node.js control API using an authenticated service credential over a private network. Each service owns its own database and deploy process.

The Flutter client receives short-lived, room-scoped LiveKit access tokens from the trusted backend flow and connects directly to LiveKit. It does not send media through Node.js or Laravel.

Do not rewrite the existing Laravel backend or Flutter app. Do not port wallet, gifts, PK scoring, login, user profiles, moderation or other business features into the RTC platform. The RTC platform handles media sessions, room/participant operations, platform infrastructure and operational metrics only.

## Performance and resource rules

- Use Fastify, not a heavy application framework, unless profiling demonstrates a concrete need.
- Keep API handlers short and asynchronous. Never run FFmpeg/transcoding, media relaying or other CPU-heavy work inside API requests.
- Use bounded database pools, request body limits, timeouts, pagination and rate limits.
- Use parameterized SQL and proper indexes. Avoid N+1 queries and fetching entire room/participant datasets.
- Keep the API stateless and horizontally scalable; do not make in-memory state authoritative.
- Use background workers only for work that must be retried or decoupled. Avoid unbounded queues and duplicate job processing.
- Reuse long-lived database and Redis connections safely. Do not connect/disconnect on every request.
- Add caching only where data can be safely invalidated and measured.
- Measure event-loop delay, heap/RSS, CPU, request latency, database pool wait time, Redis latency and error rates.
- Benchmark realistic concurrency and workload before claiming resource efficiency or capacity.
- Run multiple Node processes/replicas only after measuring workload and memory limits. Coordinate idempotency and state through PostgreSQL/Redis, never process memory.

## Required product capabilities

1. App registration and scoped integration credentials.
2. Room/session creation, lookup, lifecycle and idempotency.
3. Trusted token issuance with short expiry and room-specific grants.
4. Host, guest, co-host, viewer and moderator roles.
5. One-to-one voice/video, group calls, voice rooms and PK battles.
6. Participant listing, mute, unpublish, remove and room termination.
7. Track/subscription management and adaptive quality policy.
8. LiveKit webhook signature verification, durable event inbox, deduplication, asynchronous processing and reconciliation.
9. Server/node registration, heartbeat, metrics, health, scheduler enable/disable and graceful drain.
10. Regional inventory and routing policies.
11. Separate Next.js admin login, MFA-ready identity flow, RBAC, audit logs and operational dashboard.
12. Broadcast ingest/egress bridge, packaging, recording lifecycle and HLS/LL-HLS for passive audiences.
13. Usage metering: publisher minutes, viewer minutes, participant minutes, relay traffic, media egress, recording and storage.
14. Alerting, incident handling, backups, restore drills and disaster recovery.
15. Flutter migration adapter and rollout/rollback documentation.

A page, route or placeholder is not a completed feature. It must work end-to-end and have tests.

## First task: audit and repair the starter

Inspect every file before expanding the system.

- Check the Fastify app, TypeScript compiler settings, environment validation, error handling, request logging and graceful shutdown.
- Verify the exact LiveKit SDK API and webhook receiver implementation against its pinned documentation.
- Add a PostgreSQL pool with conservative limits and explicit connection lifecycle.
- Replace the initial shared-secret placeholder with scoped app credentials stored as hashes, rotation and revocation.
- Ensure no untrusted client can choose its own grants or permissions.
- Design durable SQL migrations and idempotent webhook/event processing.
- Audit Next.js version, scripts, lint/build and API client.
- Check LiveKit configuration and networking against official documentation.
- Identify missing deployment files, tests and operational assumptions.

Fix defects before adding features.

## Implementation stages

### Stage A — Baseline
- Inspect repository and environment.
- Produce a concise plan and acceptance criteria.
- Verify Node LTS and pinned package versions.
- Run current `npm install`, typecheck, tests and frontend checks.
- Record actual failures.

### Stage B — Secure control plane
- Complete API configuration, logging, error handling, graceful shutdown and health/readiness checks.
- Add PostgreSQL migrations, indexes, repositories and transaction boundaries.
- Implement registered app credentials, scope checks, rotation, expiry and revocation.
- Implement room/session APIs, trusted authorization and short-lived LiveKit tokens.
- Add participant/room management using the official LiveKit SDK.
- Implement webhook verification, durable inbox, deduplication and reconciliation.
- Add tests for authorization, invalid inputs, retry behavior and provider failures.

### Stage C — Operations API and admin panel
- Implement admin authentication, MFA integration point, RBAC and immutable audit events.
- Build dashboard from real persisted metrics and monitoring queries.
- Implement room, participant, node, region, quality, broadcast, recording, alert and audit modules.
- Do not display placeholder metrics as live.
- Add dangerous-action confirmation and server-side permission checks.

### Stage D — Media infrastructure
- Pin LiveKit and Redis versions.
- Prepare a single-node staging setup with TLS, UDP media ports, ICE and TURN.
- Prepare multi-node configuration and test room placement.
- Implement health checks, node heartbeat and graceful drain.
- Add a self-hosted broadcast origin and verified LiveKit egress/bridge.
- Keep media traffic outside Node.js.

### Stage E — Flutter integration
- Create a thin media adapter so existing screens do not depend on provider-specific APIs.
- Map Agora channel/token/publish/subscribe/participant events to LiveKit.
- Preserve existing UI, login, wallet, gifts, PK rules and business behavior.
- Add permissions, audio routing, lifecycle and reconnection behavior.
- Test Android/iOS devices, mobile data, Wi-Fi, Bluetooth and restrictive NAT.
- Keep Agora rollback support until sign-off.

### Stage F — Reliability and release
- Create realistic load-test scenarios from measured production traffic.
- Test node loss, Redis interruption, API outage, webhook retry, packet loss and regional degradation.
- Implement backup/restore and incident runbooks.
- Produce canary rollout and rollback procedures.
- Do not cut over production without explicit operator approval.

## Quality requirements

- Use strict TypeScript and validate all external input.
- Apply least privilege and deny by default.
- Use transactions and idempotency for retryable actions.
- Never log credentials, tokens, private URLs or sensitive personal data.
- Do not claim a single room scales across many SFUs unless a verified architecture provides it.
- Distinguish interactive WebRTC viewers from passive HLS viewers.
- Do not invent capacity, latency, uptime or cost figures.
- Pin production dependencies and container tags; commit the lockfile.
- Add tests and docs as changes are made.
- Keep comments concise and natural. No AI narration or filler comments.
- Apply Rahul Singh (`@itxrahulsingh`) attribution in source files only; never place it in visible UI.

## Report after each stage

List files changed, features completed, commands run, actual test/build results, remaining gaps, security concerns and exact next action. Never claim an unrun test passed.

---

# Prompt: local development build

> Read `AGENTS.md` and `AI_BUILD_PROMPT.md`. Work in LOCAL DEVELOPMENT mode only. Inspect the full repository, repair the starter and implement the next complete vertical slice. Use Node.js 26 LTS, TypeScript and Fastify for the RTC API. Start PostgreSQL and Redis with the development Compose file. Install dependencies and commit/update lockfiles. Run migrations, tests, typecheck and admin-panel build. Do not connect to production or modify any existing app/backend. Do not store secrets in Git. Continue until the local API and admin panel run. Report exact commands, URLs, test results and remaining work.

# Prompt: Hetzner staging build and deployment

> Read `AGENTS.md`, `AI_BUILD_PROMPT.md` and `docs/03-hetzner-deployment.md`. Work in HETZNER STAGING mode. Do not deploy to production. First inspect the target Ubuntu host, active services, disks, firewall, IPs, existing web server configuration and deployments. Do not overwrite or restart unrelated services. Propose exact host changes and ports before applying them. Back up configuration that must change. Deploy the RTC platform in an isolated directory with dedicated service accounts, pinned images, private data services, TLS, LiveKit host networking and required UDP/TURN paths. Validate mobile ICE connectivity and webhook verification. If any action could affect existing sites, databases, SSH access, firewall policy or production traffic, stop and request approval. Finish with a deployment report and rollback commands.

# Prompt: production release

> Read all project and operations documentation. Prepare a production release plan only. Do not execute cutover. Include capacity-test evidence, security review, backups and verified restore, alerting/on-call, canary stages, Agora rollback, database migration plan, firewall review, certificate renewal, recovery objectives and explicit approval gates. Clearly separate proven results from assumptions.
