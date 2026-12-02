# Hetzner production layout

Use dedicated servers with separate roles:
- Media nodes: LiveKit, host networking, public IPv4/IPv6, dedicated UDP range.
- Control plane: Node.js 26 LTS + Fastify API and separately managed background workers where required.
- Data plane: PostgreSQL and Redis HA on private networking.
- Broadcast: SRS origins and independent FFmpeg workers.
- Observability: Prometheus, Grafana, Loki, Alertmanager.

Do not assume one Hetzner server or one region is sufficient. Determine capacity from measured publishers, subscribed tracks, bitrates, packet rates and egress.

## Media node network

Example ports for the sample LiveKit config:
- TCP 443: TLS/WSS via supported edge proxy or direct TLS setup.
- TCP 7880: LiveKit API/signaling service; restrict to trusted ingress.
- TCP 7881: ICE/TCP fallback.
- UDP 50000-60000: WebRTC media.
- UDP 3478 and TCP 5349: TURN as configured.
- TCP 6789: Prometheus metrics, private network only.

Configure Hetzner Cloud Firewall / dedicated-server firewall and host firewall consistently. Test from mobile networks, CGNAT and restrictive networks.

## Deployment

Use Ansible to:
1. Provision OS and security updates.
2. Create non-root service accounts.
3. Install Docker Engine and Compose plugin.
4. Configure firewall rules.
5. Install TLS certificates.
6. Install LiveKit config and secrets with restrictive permissions.
7. Deploy pinned image version.
8. Register node with control plane.
9. Validate health and UDP connectivity.
10. Enable scheduling only after health checks pass.

Media nodes should use host networking. Do not put UDP media through a generic HTTP reverse proxy.
