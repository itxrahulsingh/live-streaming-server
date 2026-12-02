# Initial API contracts

Base path: `/api/v1`

## Server-to-server integration

`POST /sessions`
- Headers: `Authorization: Bearer <scoped integration credential>`
- Body: `app_id`, `external_room_id`, `room_type`, `host_user_id`, optional `max_participants` and an idempotency key.
- Returns: RTC session identifier, LiveKit room identity and lifecycle state.

`POST /sessions/{session}/token`
- Headers: `Authorization: Bearer <scoped integration credential>`
- Body: trusted user identity and a signed/verified authorization context from the existing business backend.
- The RTC API derives LiveKit grants from validated application policy. It must not blindly accept publish permissions, roles or arbitrary room names from an untrusted Flutter request.

The existing Laravel business backend calls these routes from its server. The Flutter app must not possess the integration credential.

## Admin

`GET /admin/dashboard`
`GET /admin/rooms`
`GET /admin/rooms/{room}`
`POST /admin/rooms/{room}/terminate`

Admin APIs require real admin identity, MFA, RBAC, CSRF protection where cookie sessions are used and audit records. Do not use a shared static bearer token in production.

## Webhooks

`POST /webhooks/livekit`
- Verify the signature with the official LiveKit SDK receiver using the original request body.
- Persist the verified event before acknowledging.
- Deduplicate events and process asynchronously.

## Error format

Use consistent JSON errors with request ID, stable error code and safe message. Never return secrets, raw provider credentials or internal stack traces.
