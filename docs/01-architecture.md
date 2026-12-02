# Architecture and system boundaries

## Keep existing systems
- Existing Flutter application: keep product UI and business workflows.
- Existing Laravel backend: remains source of truth for users, wallet, gifts, PK score, moderation decisions and entitlements.
- New RTC platform: media session orchestration, LiveKit access tokens, room operations, media infrastructure inventory and operational analytics.

## Media path
Flutter SDK connects directly to LiveKit over WebRTC. Audio/video does not transit either control API.

## Control path
Existing Laravel business backend authenticates the user, authorizes the action, calls the independent Node.js RTC Control API using server-to-server credentials, and returns the resulting LiveKit URL/token to Flutter.

## Broadcast path
For large passive audiences, use an explicit egress/bridge from the interactive room to SRS, then package HLS/LL-HLS and deliver through an edge/CDN layer. This repository does not yet include that bridge or a production CDN implementation.

## Single-room limitation
A self-hosted LiveKit room is hosted by one SFU node. Redis coordinates distributed nodes and placement of different rooms; it does not transparently shard one large room across unlimited SFUs. Use broadcast distribution for large passive audiences.
