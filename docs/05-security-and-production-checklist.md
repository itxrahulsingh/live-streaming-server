# Security and production checklist

## Critical items before production
- Replace starter shared-secret integration middleware with per-application credentials, hashed at rest, scoped, rotated and revocable.
- Replace starter admin bearer token with database-backed administrators, MFA, secure HttpOnly cookies, CSRF protection and RBAC.
- Verify LiveKit webhook JWT signature and raw-body SHA-256 claim against the exact deployed LiveKit version; add tests with official SDK-generated webhook fixtures.
- Add webhook event idempotency and durable queue processing.
- Derive participant permissions from trusted existing backend authorization; never trust client-provided role/grants.
- Add room ownership checks and application scoping to every API.
- Add rate limits, request IDs, audit logs and alerting.
- Restrict LiveKit API, Redis, database and Prometheus ports to private networks.
- Pin all container images; do not use `latest` in production.
- Store secrets in a secret manager; rotate credentials.
- Add PostgreSQL backup, point-in-time recovery and restore drills.
- Add Redis HA and tested failover.
- Add monitoring for join success, time-to-first-frame, packet loss, jitter, RTT, disconnects, CPU, packet rate and egress.
- Perform load and failure tests on actual server hardware/network.
- Define SLOs and incident response/on-call ownership.
- Complete privacy, retention, recording consent and applicable legal review.

## Important scaffold limitations
The included admin authentication is a local placeholder and must not be exposed publicly. The room API needs database persistence, app registration/authorization, ownership checks and idempotency. Node agent, metrics ingestion, broadcast bridge, CDN edge, recording lifecycle and complete admin modules are not implemented in this initial scaffold.
