# Implementation gaps

This repository is an initial engineering starter, not a production-ready RTC platform.

## Current starter status

- The RTC Control API is a small Node.js 26 + TypeScript + Fastify service with a liveness endpoint, strict TypeScript configuration, basic structured logging, request limits and graceful shutdown.
- The API package includes the official LiveKit JavaScript server SDK, but room authorization, token issuance and provider operations still need implementation and tests.
- PostgreSQL and Redis are available through the development Compose file. The API does not yet have database repositories or migrations.
- The Next.js administration panel is a UI scaffold and is not yet connected to authenticated APIs or live metrics.
- LiveKit, TURN, broadcast bridge, recording, monitoring, alerting and node-agent deployment require environment-specific implementation and validation.

## Required before production

1. Complete application registration and scoped integration credentials.
2. Implement PostgreSQL schema, migrations, repositories, transactions and retention.
3. Add trusted room authorization and short-lived token generation with the pinned LiveKit SDK.
4. Implement webhook verification using the official SDK, durable event storage, deduplication and reconciliation.
5. Replace placeholder admin behavior with real identity, MFA, RBAC and audit records.
6. Complete room/participant/node/region/quality/broadcast/recording/usage APIs.
7. Integrate the existing Flutter app through a thin media provider adapter.
8. Complete TURN and self-hosted broadcast delivery.
9. Add observability, alerting, load testing, recovery tests and operational runbooks.

Do not describe any of these items as complete until implemented and verified.
