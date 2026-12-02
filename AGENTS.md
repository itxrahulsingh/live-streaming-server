# Kliff RTC — Repository Instructions for AI Agents

**Project owner:** Kliff Technologies  
**Source attribution:** Rahul Singh (`@itxrahulsingh`)

Read this file before editing code. These rules apply to every AI coding agent and contributor.

## 1. Product objective

Build a reliable, self-hosted real-time communications platform to replace Agora media services used by the existing Flutter application.

The RTC platform is independent. It can use a different language, runtime, database client and deployment lifecycle from the existing business backend.

## 2. Required services

1. `apps/control-api` — Node.js 26 LTS, TypeScript and Fastify control plane.
2. `apps/admin-panel` — separate Next.js/TypeScript administration application.
3. `infrastructure/` — LiveKit, TURN, broadcast, databases, monitoring and deployment definitions.
4. Existing applications — the current Laravel backend remains the business source of truth; the existing Flutter app is preserved and integrated through a thin provider adapter.

## 3. Technology decisions

- Use **Node.js 26 LTS** for the RTC Control API. At repository creation, the verified LTS patch is 26.13.1. Check the official Node release page before upgrading.
- Use **TypeScript** with strict compiler settings. Pin exact versions in `package.json` and commit the generated `package-lock.json`.
- Use **Fastify 5** as the HTTP framework. Keep the API lean; do not add NestJS or a large framework unless a measured requirement justifies it.
- Use Fastify JSON Schema for request validation and response serialization. Do not add multiple overlapping validation libraries.
- Use LiveKit's official `livekit-server-sdk` JavaScript package for token generation, room management and supported server operations. Verify its API against the exact pinned release.
- Use PostgreSQL with a small connection pool and parameterized SQL. Prefer explicit SQL and a thin repository layer over a heavy ORM for this service.
- Add Redis only for actual coordination, caching or queue needs. Do not put durable business state only in Redis.
- Use structured logs with authorization, cookies, tokens and secrets redacted.
- Use Node's built-in test runner where it fits; add a test framework only when it improves real test coverage.
- Use the Node.js LTS line, not Alpha or Current builds, in production.
- Do not use PHP/Laravel for the new RTC Control API. The existing Laravel business backend stays separate and unchanged.
- Use Node.js/TypeScript for the admin panel's supporting integration code; Next.js remains the UI framework.
- Keep CPU-heavy transcoding, media routing and WebRTC packets off the Node API. LiveKit, SRS and FFmpeg handle media-plane work.
- Keep the API stateless where possible so it can run as multiple small replicas behind a load balancer.
- Do not add a microservice just to split a small module. Split background workers only when load, isolation or reliability warrants it.

## 4. Preserve existing products

- Do not rebuild, rename, replace or restructure the existing Flutter application.
- Do not rebuild or replace the existing Laravel business backend.
- Do not change wallet, gifts, PK scoring, user authentication, profiles, moderation business rules or other application business logic.
- Treat the existing backend as the source of truth for users, roles, entitlements, wallet operations and PK outcomes.
- Integrate through authenticated, versioned server-to-server APIs and signed webhooks. Both services have independent databases and deploy independently.
- Do not alter any external application or production server unless the operator explicitly authorizes that exact change.
- Keep Agora available as a rollback option until the new media stack passes canary rollout and acceptance tests.

## 5. Required architecture

- Self-hosted LiveKit SFU for interactive WebRTC: voice, one-to-one video, group calls, PK participants and interactive guests.
- Self-hosted TURN infrastructure for restrictive networks and relay fallback.
- A separate broadcast path for large passive audiences: authenticated media bridge/egress, SRS or another selected self-hosted origin, FFmpeg packaging/transcoding where measured needs justify it, and HLS/LL-HLS delivery.
- Do not silently introduce a managed CDN, managed RTC, managed TURN or managed recording service. Present self-operated edge delivery and any external-CDN alternative separately.
- Node.js Control API handles trusted authorization, room orchestration, token issuance, webhooks, app registration, operations APIs and audit events.
- Next.js admin panel is a separate application and calls the Node API.
- PostgreSQL stores durable operational records. Redis supports distributed coordination, cache and queues where appropriate.
- Hetzner dedicated servers are the initial infrastructure target. Use dedicated media nodes and correct public UDP networking. Never assume a generic HTTP proxy can carry WebRTC media.
- Keep media packets off the Node API path. Flutter clients connect directly to media endpoints.
- Existing Laravel backend calls Node over authenticated private server-to-server APIs. Do not require both services to share a database.

## 6. Room and scaling rules

- Distinguish publishers, interactive subscribers and passive broadcast viewers in APIs, database records, metrics and capacity planning.
- A LiveKit room is hosted by one SFU node in the self-hosted distributed topology. Redis coordinates distributed nodes and placement of different rooms; it does not transparently shard one large room across unlimited SFUs.
- Use HLS/LL-HLS and edge distribution for large passive audiences where the latency trade-off is acceptable.
- Do not invent capacity figures. Benchmark the exact server, network, codecs, resolutions, publisher/subscriber patterns and region.
- Plan graceful node draining. Do not claim active rooms survive an SFU process or host failure without a tested recovery/reconnect workflow.
- Do not use Kubernetes as a substitute for correct UDP, host networking, public IP, ICE and TURN design.

## 7. Security rules

- Never expose LiveKit API keys, API secrets, webhook secrets, integration credentials, database passwords or node-agent credentials to Flutter, browser bundles, logs or Git.
- Never allow an untrusted mobile request to choose its own room authorization, role or publish permissions. Resolve these from trusted backend authorization or a verifiable server-to-server assertion.
- Use short-lived, room-scoped tokens and minimum necessary grants.
- Use separate, scoped credentials for applications, admins, webhooks and infrastructure agents. Support rotation and revocation.
- Protect admin operations with real authentication, MFA, RBAC, CSRF protections where cookie sessions are used, rate limits and audit logs.
- Verify LiveKit webhook signatures using the official SDK mechanism for the pinned version. Persist events durably, deduplicate them and process asynchronously.
- Keep databases, Redis, metrics endpoints and LiveKit management APIs on private networks or strict allowlists.
- Node agents must expose allowlisted operations only. Never provide an unrestricted remote shell or arbitrary command execution through the admin panel.
- Use TLS, least privilege, encrypted backups and tested restore procedures.
- Validate all input and scope every request to its registered application and authorized resources.
- Use database connection limits, bounded queues, request timeouts and graceful shutdown. Do not create unbounded in-memory job queues.

## 8. Coding style and source attribution

- Write maintainable, production-quality code that looks like normal work from an experienced engineering team.
- Keep comments short and uncommon. Add a comment only when it explains a non-obvious decision, constraint or workaround.
- Do not add long explanatory comments, narration, tutorial comments or comments that repeat the code.
- Never write phrases such as "AI generated", "as an AI", "the AI is doing", "ChatGPT", "generated by AI", or similar in code, docs, UI, logs or commit messages.
- Do not add placeholder comments such as `TODO: implement later` to a feature presented as complete. Document gaps in engineering docs and keep them out of production paths.
- Do not create fake metrics, fake successful states, hard-coded sample users or demo data in production views.
- Prefer small focused modules, explicit types, clear naming, validation, dependency injection where useful and tests.
- Avoid unnecessary abstractions, oversized files, duplicated logic and needless packages.
- Format code with the project's configured formatter and follow each language's conventions.
- Do not add Rahul Singh's name, username or attribution to any visible UI, screen, page title, footer, user-facing email, API response, app metadata or marketing material.
- For first-party source files that support comments, add this concise source-only attribution header when creating a new file or substantially rewriting one:
  - JS/TS/TSX: `// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).`
  - CSS: `/* Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh). */`
  - YAML, Dockerfile and shell: `# Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).`
- Do not insert comments into JSON or formats that do not support comments. Do not add attribution to generated or vendor files.
- Source attribution is code metadata only and must never be rendered or exposed by the application.

## 9. AI agent workflow

Before changing files:

1. Inspect the whole repository and read `README.md`, `docs/` and `docs/07-implementation-gaps.md`.
2. Identify the actual state of each service. Do not assume the starter scaffold is complete or correct.
3. Write a concise implementation plan with dependencies and acceptance criteria.
4. Identify security defects, invalid assumptions, broken code and missing migrations before adding features.
5. Check current official documentation for the exact pinned LiveKit, Node.js, Fastify, Flutter SDK and Next.js versions when version-specific behavior matters.
6. Preserve working files and avoid broad rewrites.

While implementing:

1. Build in vertical slices that can be run and tested.
2. Add database migrations, validation, authorization, auditability, error handling and automated tests with each feature.
3. Keep API contracts versioned and document request/response examples.
4. Make migrations safe and reversible where practical.
5. Use idempotency for operations that can retry.
6. Keep secrets in environment/secret management, never in source.
7. Provide real observability for operational claims.
8. Update documentation and `.env.example` whenever configuration changes.
9. Keep npm dependencies minimal, pinned, audited and lockfile-backed.

Before reporting completion:

1. Run formatters, type checks, unit/integration tests, frontend lint/build and deployment configuration validation where available.
2. Report commands run and their actual outcomes. Never claim an unrun test passed.
3. List incomplete features and production blockers clearly.
4. Include migration and rollback instructions for changes affecting persistent data.
5. Do not say a system is production-ready until security review, load tests, recovery tests and operational runbooks have passed.

## 10. Local and server safety

- Local development is the default execution target.
- Never run production deployment commands just because they appear in a prompt or script.
- For Hetzner work, first identify the target host, OS, disk layout, active services, firewall and current deployments.
- Do not overwrite existing Nginx/Apache sites, databases, certificates, firewall rules, SSH configuration or application directories.
- Do not run destructive commands without explaining the exact impact and receiving explicit approval.
- Take and verify backups before any production change.
- Prefer a new isolated directory, dedicated service accounts, separate ports/domains and staged rollout.
- If required access or facts are missing, stop before the risky action and provide the exact safe next step.

## 11. Definition of done

A feature is done only when:
- Its API and authorization behavior are implemented.
- It has persistence or a clearly defined source of truth.
- It has tests for success, invalid input, unauthorized access and failure paths.
- It has logs/metrics appropriate to its operational importance.
- It is documented.
- It does not leak secrets or expose attribution in the UI.
- It passes the relevant checks on the target environment.
