// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState } from "react";
import { Copy, Check, Download, ExternalLink, Code2, Smartphone, Globe, Layers } from "lucide-react";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); }}
      className="btn btn-ghost btn-sm"
      style={{ position: "absolute", top: 8, right: 8 }}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}

function CodeBlock({ code, lang = "bash" }: { code: string; lang?: string }) {
  return (
    <div style={{ position: "relative" }}>
      <pre style={{
        margin: 0, padding: "14px 16px", paddingRight: 48,
        background: "var(--bg)", border: "1px solid var(--border)",
        borderRadius: 8, fontSize: 12.5, lineHeight: 1.65,
        fontFamily: "var(--font-mono)", color: "#e6edf3",
        overflowX: "auto", whiteSpace: "pre",
      }}>
        <code>{code}</code>
      </pre>
      <CopyButton text={code} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 32 }}>
      <h2 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 700, color: "var(--text)" }}>{title}</h2>
      {children}
    </div>
  );
}

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <h3 style={{ margin: "0 0 10px", fontSize: 13.5, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>{title}</h3>
      {children}
    </div>
  );
}

const API_BASE = (typeof window !== "undefined"
  ? (process.env.NEXT_PUBLIC_CONTROL_API_URL ?? window.location.origin)
  : (process.env.NEXT_PUBLIC_CONTROL_API_URL ?? "http://localhost:8080"));
const BASE_URL = `${API_BASE}/api/v1`;

const SDKS = [
  {
    platform: "Flutter / Dart",
    icon: <Smartphone size={18} />,
    pkg: "kliff_rtc",
    install: `# pubspec.yaml
dependencies:
  kliff_rtc: ^1.0.0`,
    snippet: `import 'package:kliff_rtc/kliff_rtc.dart';

// 1. Init once at app startup (native only)
KliffRtcEngine.initialize();

// 2. Create engine
final engine = KliffRtcEngine();

// 3. Fetch token bundle from your backend
final client = KliffTokenClient(
  baseUrl: 'https://api.yourapp.com',
  appCredential: 'kliff_live_YOUR_CREDENTIAL',
);
final bundle = await client.createSession(
  externalRoomId: 'room-\${callId}',
  roomType: KliffRoomType.groupCall,
  hostUserId: userId,
  identity: userId,
  role: KliffRole.host,
);

// 4. Join room
final room = await engine.joinRoom(KliffRoomConfig(
  bundle: bundle,
  identity: userId,
  role: KliffRole.host,
  roomType: KliffRoomType.groupCall,
));

// 5. Listen for events
room.events.listen((event) {
  switch (event) {
    case KliffParticipantJoined(:final participant):
      print('\${participant.name} joined');
    case KliffParticipantLeft(:final participant):
      print('\${participant.name} left');
    case KliffConnectionStateChanged(:final state):
      print('State: \$state');
    default: break;
  }
});

// 6. Render video
KliffVideoView(participant: room.localParticipant, mirror: true)
KliffVideoView(participant: remoteParticipant)

// 7. Leave
await engine.leaveRoom();`,
    color: "#54c5f8",
  },
  {
    platform: "iOS / Swift",
    icon: <Smartphone size={18} />,
    pkg: "KliffRTC",
    install: "// Swift Package Manager\n.package(url: \"https://your-repo/kliff-rtc-swift.git\", from: \"1.0.0\")",
    snippet: `import KliffRTC

let room = KliffRoom()
try await room.connect(serverUrl, token: token)`,
    color: "#f05138",
  },
  {
    platform: "Android / Kotlin",
    icon: <Smartphone size={18} />,
    pkg: "com.kliff:kliff-rtc-android",
    install: "// build.gradle.kts\nimplementation(\"com.kliff:kliff-rtc-android:1.+\")",
    snippet: `val room = KliffRTC.create(applicationContext)
room.connect(serverUrl, token)`,
    color: "#3ddc84",
  },
  {
    platform: "React / Web",
    icon: <Globe size={18} />,
    pkg: "@kliff/rtc-react",
    install: "npm install @kliff/rtc-react @kliff/rtc-client",
    snippet: `import { KliffRoom, VideoConference } from '@kliff/rtc-react';

<KliffRoom serverUrl={serverUrl} token={token} connect>
  <VideoConference />
</KliffRoom>`,
    color: "#3b82f6",
  },
  {
    platform: "JavaScript / Vanilla",
    icon: <Globe size={18} />,
    pkg: "@kliff/rtc-client",
    install: "npm install @kliff/rtc-client",
    snippet: `import { Room } from '@kliff/rtc-client';

const room = new Room();
await room.connect(serverUrl, token);`,
    color: "#f7df1e",
  },
  {
    platform: "React Native",
    icon: <Layers size={18} />,
    pkg: "@kliff/rtc-react-native",
    install: "npm install @kliff/rtc-react-native @kliff/rtc-client",
    snippet: `import { KliffRoom } from '@kliff/rtc-react-native';

<KliffRoom serverUrl={serverUrl} token={token} connect />`,
    color: "#61dafb",
  },
];

const ROLES_TABLE = [
  { role: "host",      publish: "✓", subscribe: "✓", admin: "—", note: "Session creator" },
  { role: "co_host",   publish: "✓", subscribe: "✓", admin: "—", note: "Trusted co-presenter" },
  { role: "moderator", publish: "✓", subscribe: "✓", admin: "✓", note: "Can kick/mute participants" },
  { role: "guest",     publish: "✓", subscribe: "✓", admin: "—", note: "Regular participant" },
  { role: "viewer",    publish: "—", subscribe: "✓", admin: "—", note: "Audience / watch only" },
];

export default function DeveloperPage() {
  const [activeTab, setActiveTab] = useState<"guide" | "sdks" | "laravel" | "webhooks" | "postman">("guide");

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Developer docs</h1>
          <div className="subtitle">Integration guide for mobile apps, web clients, and backend servers</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <a
            href={`${API_BASE}/docs`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-ghost btn-sm"
          >
            <ExternalLink size={13} /> Swagger UI
          </a>
          <a
            href={`${API_BASE}/docs/json`}
            download="kliff-rtc-openapi.json"
            className="btn btn-primary btn-sm"
          >
            <Download size={13} /> OpenAPI spec
          </a>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 28, borderBottom: "1px solid var(--border)", paddingBottom: 0 }}>
        {([
          { id: "guide",    label: "Integration guide", icon: <Code2 size={14} /> },
          { id: "sdks",     label: "SDKs & packages",   icon: <Layers size={14} /> },
          { id: "laravel",  label: "Laravel / PHP",      icon: <Layers size={14} /> },
          { id: "webhooks", label: "Webhooks",           icon: <Globe size={14} /> },
          { id: "postman",  label: "Postman / testing",  icon: <Download size={14} /> },
        ] as const).map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className="btn btn-ghost btn-sm"
            style={{
              borderBottom: activeTab === tab.id ? "2px solid var(--accent)" : "2px solid transparent",
              borderRadius: "6px 6px 0 0",
              color: activeTab === tab.id ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* ── Integration guide tab ── */}
      {activeTab === "guide" && (
        <div>
          <div className="alert alert-info" style={{ marginBottom: 24 }}>
            <Code2 size={15} style={{ flexShrink: 0 }} />
            <span>Base URL: <code style={{ fontFamily: "var(--font-mono)" }}>http://your-api-host:8080/api/v1</code> — replace with your deployed hostname. The interactive Swagger UI is at <code style={{ fontFamily: "var(--font-mono)" }}>/docs</code>.</span>
          </div>

          <Section title="Overview">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Your backend (Laravel, Node, etc.) calls the Kliff RTC API to create sessions and issue tokens.
              Your mobile/web client <strong style={{ color: "var(--text)" }}>never calls the Kliff API directly</strong> — it only receives the token and server URL from your backend, then connects using the Kliff RTC SDK.
            </p>
            <CodeBlock lang="text" code={`Client app  →  Your backend  →  POST /api/v1/sessions       (create session)
                           →  POST /api/v1/sessions/:id/token  (issue token per user)
Client app  ←  Your backend  ←  { token, server_url }
Client app  →  KliffRoom.connect(server_url, token)            (join room)`} />
          </Section>

          <Section title="Authentication">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Every request uses your app credential issued from the Admin panel → Apps page. Keep it secret — it lives only on your server.
            </p>
            <CodeBlock code={`Authorization: Bearer kliff_<your_credential_here>`} />
          </Section>

          <Section title="Step 1 — Create a session">
            <SubSection title="Request">
              <CodeBlock code={`POST ${BASE_URL}/sessions
Authorization: Bearer kliff_<credential>
Content-Type: application/json

{
  "app_id": "your-app-uuid",
  "external_room_id": "chat-room-123",
  "room_type": "group_call",
  "host_user_id": "user-456",
  "max_participants": 50,
  "idempotency_key": "room-123-session-1"
}`} />
            </SubSection>
            <SubSection title="Response (201)">
              <CodeBlock code={`{
  "session_id": "019xxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "room_name": "group_call-aBcDeFgH",
  "status": "pending",
  "created_at": "2026-12-02T07:00:00.000Z"
}`} />
            </SubSection>
            <SubSection title="Room types">
              <div className="panel">
                <table>
                  <thead><tr><th>Value</th><th>Use case</th></tr></thead>
                  <tbody>
                    {[
                      ["one_to_one",  "1-on-1 video/voice call between two users"],
                      ["group_call",  "Multi-party video/voice (up to max_participants)"],
                      ["voice_room",  "Audio-only room, no video"],
                      ["pk_battle",   "PK-style dual stream (streamer vs streamer)"],
                      ["broadcast",   "One host streams to many viewers (low-latency)"],
                    ].map(([v, d]) => (
                      <tr key={v}><td className="mono">{v}</td><td style={{ color: "var(--text-muted)" }}>{d}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SubSection>
          </Section>

          <Section title="Step 2 — Issue a token per participant">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Call this once per user who needs to join. Each token is scoped to one room and expires in 1 hour.
            </p>
            <SubSection title="Request">
              <CodeBlock code={`POST ${BASE_URL}/sessions/019xxx-xxxx/token
Authorization: Bearer kliff_<credential>
Content-Type: application/json

{
  "user_id": "user-789",
  "role": "guest",
  "display_name": "Alice"
}`} />
            </SubSection>
            <SubSection title="Response (200)">
              <CodeBlock code={`{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "server_url": "wss://your-rtc-host:7880",
  "expires_at": "2026-12-02T08:00:00.000Z"
}`} />
            </SubSection>
            <SubSection title="Role permissions">
              <div className="panel">
                <table>
                  <thead><tr><th>Role</th><th>Publish</th><th>Subscribe</th><th>Room admin</th><th>Use case</th></tr></thead>
                  <tbody>
                    {ROLES_TABLE.map(r => (
                      <tr key={r.role}>
                        <td className="mono">{r.role}</td>
                        <td style={{ textAlign: "center", color: r.publish === "✓" ? "var(--green)" : "var(--text-dim)" }}>{r.publish}</td>
                        <td style={{ textAlign: "center", color: r.subscribe === "✓" ? "var(--green)" : "var(--text-dim)" }}>{r.subscribe}</td>
                        <td style={{ textAlign: "center", color: r.admin === "✓" ? "var(--green)" : "var(--text-dim)" }}>{r.admin}</td>
                        <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{r.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SubSection>
          </Section>

          <Section title="Step 3 — Connect with the Kliff RTC SDK">
            <SubSection title="Flutter (kliff_rtc)">
              <CodeBlock lang="dart" code={`import 'package:kliff_rtc/kliff_rtc.dart';

// token + serverUrl come from your backend (Step 1 + 2 above)
final engine = KliffRtcEngine();
final room = await engine.joinRoom(KliffRoomConfig(
  bundle: KliffTokenBundle(
    serverUrl: serverUrl,
    token: token,
    sessionId: sessionId,
  ),
  identity: userId,
  role: KliffRole.host,         // host | coHost | guest | viewer | moderator
  roomType: KliffRoomType.groupCall,
));

// Render local video
KliffVideoView(participant: room.localParticipant, mirror: true)

// Listen for events (sealed class — exhaustive switch)
room.events.listen((event) {
  switch (event) {
    case KliffParticipantJoined(:final participant):
      setState(() => participants.add(participant));
    case KliffParticipantLeft(:final participant):
      setState(() => participants.remove(participant));
    case KliffMuteStateChanged(:final participant, :final micMuted):
      // update mute indicator
      break;
    case KliffRoomEnded():
      Navigator.pop(context);
    default: break;
  }
});`} />
            </SubSection>
            <SubSection title="iOS (Swift)">
              <CodeBlock lang="swift" code={`import KliffRTC

let room = KliffRoom()
try await room.connect(serverUrl, token: token)`} />
            </SubSection>
            <SubSection title="Android (Kotlin)">
              <CodeBlock lang="kotlin" code={`val room = KliffRTC.create(applicationContext)
room.connect(serverUrl, token)`} />
            </SubSection>
            <SubSection title="Web (React)">
              <CodeBlock lang="tsx" code={`import { KliffRoom, VideoConference } from '@kliff/rtc-react';

<KliffRoom serverUrl={serverUrl} token={token} connect>
  <VideoConference />
</KliffRoom>`} />
            </SubSection>
          </Section>

          <Section title="Error codes">
            <div className="panel">
              <table>
                <thead><tr><th>HTTP</th><th>Code</th><th>Meaning</th></tr></thead>
                <tbody>
                  {[
                    ["400", "VALIDATION_ERROR",  "Missing or invalid request field"],
                    ["401", "UNAUTHORIZED",       "Missing or invalid app credential"],
                    ["403", "FORBIDDEN",          "app_id doesn't match credential, or session belongs to another app"],
                    ["404", "NOT_FOUND",          "Session ID not found"],
                    ["409", "SESSION_ENDED",      "Session has ended — no new tokens can be issued"],
                    ["500", "INTERNAL_ERROR",     "Server error — retry with backoff"],
                  ].map(([code, name, msg]) => (
                    <tr key={name}>
                      <td className="mono">{code}</td>
                      <td className="mono" style={{ color: "var(--red)" }}>{name}</td>
                      <td style={{ color: "var(--text-muted)" }}>{msg}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      )}

      {/* ── SDKs tab ── */}
      {activeTab === "sdks" && (
        <div>
          <p style={{ margin: "0 0 24px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
            Use the official <strong style={{ color: "var(--text)" }}>Kliff RTC SDKs</strong> — open-source, production-ready, and work directly with the token and server URL returned by our API.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
            {SDKS.map(sdk => (
              <div key={sdk.platform} className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ color: sdk.color }}>{sdk.icon}</span>
                    <h2>{sdk.platform}</h2>
                  </div>
                  <span className="badge badge-blue">{sdk.pkg}</span>
                </div>
                <div className="panel-body" style={{ paddingTop: 12 }}>
                  <div style={{ marginBottom: 12 }}>
                    <div className="form-label" style={{ marginBottom: 6 }}>Install</div>
                    <CodeBlock code={sdk.install} />
                  </div>
                  {"snippet" in sdk && sdk.snippet && (
                    <div style={{ marginBottom: 12 }}>
                      <div className="form-label" style={{ marginBottom: 6 }}>Usage</div>
                      <CodeBlock code={sdk.snippet as string} />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Flutter deep-dive */}
          <div style={{ marginTop: 40 }}>
            <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700 }}>Flutter SDK — full guide</h2>
            <p style={{ margin: "0 0 24px", fontSize: 13.5, color: "var(--text-muted)" }}>
              The <code style={{ fontFamily: "var(--font-mono)" }}>kliff_rtc</code> package wraps our media engine with Kliff-specific room types, roles, and a token client. No engine internals are exposed.
            </p>

            <Section title="Installation">
              <CodeBlock lang="yaml" code={`# pubspec.yaml
dependencies:
  kliff_rtc: ^1.0.0`} />
              <div style={{ marginTop: 12 }}>
                <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--text-muted)" }}>Android — <code style={{ fontFamily: "var(--font-mono)" }}>AndroidManifest.xml</code></p>
                <CodeBlock lang="xml" code={`<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.INTERNET" />`} />
              </div>
              <div style={{ marginTop: 12 }}>
                <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--text-muted)" }}>iOS — <code style={{ fontFamily: "var(--font-mono)" }}>Info.plist</code></p>
                <CodeBlock lang="xml" code={`<key>NSCameraUsageDescription</key>
<string>Camera is used for video calls</string>
<key>NSMicrophoneUsageDescription</key>
<string>Microphone is used for voice calls</string>`} />
              </div>
            </Section>

            <Section title="Initialise once at startup">
              <CodeBlock lang="dart" code={`void main() {
  KliffRtcEngine.initialize(); // native only — no-op on Flutter web
  runApp(const MyApp());
}`} />
            </Section>

            <Section title="Fetch a token from your backend">
              <p style={{ margin: "0 0 10px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
                Use <code style={{ fontFamily: "var(--font-mono)" }}>KliffTokenClient</code> to call your backend (which calls the Kliff RTC Control API). Never call the control API directly from Flutter.
              </p>
              <CodeBlock lang="dart" code={`final client = KliffTokenClient(
  baseUrl: 'https://api.yourapp.com',   // your own backend
  appCredential: 'kliff_live_xxxx',
);

final bundle = await client.createSession(
  externalRoomId: 'room-\${callId}',
  roomType: KliffRoomType.groupCall,     // oneToOne | groupCall | voiceRoom | pkBattle | broadcast
  hostUserId: currentUser.id,
  identity: currentUser.id,
  role: KliffRole.host,                  // host | coHost | guest | viewer | moderator
  displayName: currentUser.displayName,
);
// bundle.serverUrl + bundle.token are ready to use`} />
            </Section>

            <Section title="Join a room">
              <CodeBlock lang="dart" code={`final engine = KliffRtcEngine();

final room = await engine.joinRoom(KliffRoomConfig(
  bundle: bundle,
  identity: currentUser.id,
  displayName: currentUser.displayName,
  role: KliffRole.host,
  roomType: KliffRoomType.groupCall,
  startWithCamera: true,   // ignored for viewer role
  startWithMic: true,
));`} />
            </Section>

            <Section title="Render video">
              <CodeBlock lang="dart" code={`// Local (mirror front camera)
KliffVideoView(
  participant: room.localParticipant,
  mirror: true,
  fit: KliffVideoFit.cover,
)

// Remote participant
KliffVideoView(
  participant: remoteParticipant,
  fit: KliffVideoFit.cover,
  // placeholder is an avatar circle by default
)

// PK battle — two streams side by side
Row(children: [
  Expanded(child: KliffVideoView(participant: host)),
  Expanded(child: KliffVideoView(participant: coHost)),
])`} />
            </Section>

            <Section title="Handle events">
              <CodeBlock lang="dart" code={`room.events.listen((event) {
  if (!mounted) return;
  switch (event) {
    case KliffParticipantJoined(:final participant):
      setState(() => participants.add(participant));

    case KliffParticipantLeft(:final participant):
      setState(() => participants.removeWhere((p) => p == participant));

    case KliffMuteStateChanged(:final participant, :final micMuted, :final cameraOff):
      // update UI mute indicators

    case KliffConnectionQualityChanged(:final participant, :final quality):
      // show quality badge: excellent | good | poor | lost

    case KliffActiveSpeakersChanged(:final speakers):
      // highlight active speakers

    case KliffConnectionStateChanged(:final state):
      if (state == KliffConnectionState.reconnecting) showReconnectingBanner();

    case KliffRoomEnded():
      Navigator.of(context).pop();

    default: break;
  }
});`} />
            </Section>

            <Section title="Media controls">
              <CodeBlock lang="dart" code={`// Mic
await engine.setMicrophoneEnabled(false); // mute
await engine.setMicrophoneEnabled(true);  // unmute
await room.toggleMicrophone();            // flip

// Camera
await engine.setCameraEnabled(false);
await room.toggleCamera();
await engine.switchCamera();              // flip front ↔ back

// Screen share
await engine.setScreenShareEnabled(true);

// Mute a remote participant locally (this device only)
room.setRemoteAudioMuted(remoteParticipant.identity, true);`} />
            </Section>

            <Section title="Room types — layout guide">
              <div className="panel">
                <table>
                  <thead><tr><th>Room type</th><th>Suggested layout</th><th>Typical roles</th></tr></thead>
                  <tbody>
                    {[
                      ["groupCall",  "Auto-fill grid (2–N tiles)",       "host, guest, viewer"],
                      ["oneToOne",   "Two equal columns",                 "host, guest"],
                      ["voiceRoom",  "Avatar list, no video",             "host, guest, viewer"],
                      ["pkBattle",   "Two fixed columns side-by-side",    "host, coHost, viewer"],
                      ["broadcast",  "Full-screen host + small viewers",  "host, viewer"],
                    ].map(([t, l, r]) => (
                      <tr key={t}>
                        <td><code style={{ fontFamily: "var(--font-mono)" }}>{t}</code></td>
                        <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{l}</td>
                        <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{r}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section title="Leave and clean up">
              <CodeBlock lang="dart" code={`// In your widget's dispose()
@override
void dispose() {
  engine.dispose(); // leaves room + releases all tracks
  client.dispose(); // closes HTTP client
  super.dispose();
}`} />
            </Section>
          </div>
        </div>
      )}

      {/* ── Laravel / PHP tab ── */}
      {activeTab === "laravel" && (
        <div>
          <div className="alert alert-info" style={{ marginBottom: 24 }}>
            <Code2 size={15} style={{ flexShrink: 0 }} />
            <span>All Kliff RTC API calls are made <strong style={{ color: "var(--text)" }}>server-side</strong> from Laravel. Never expose your credential or API secret to the Flutter/web client.</span>
          </div>

          <Section title="1. Laravel .env — add your credentials">
            <CodeBlock lang="env" code={`# .env
KLIFF_API_URL=http://your-api-host:8080/api/v1
KLIFF_APP_ID=your-app-uuid-from-admin-panel
KLIFF_CREDENTIAL=kliff_your_credential_here`} />
          </Section>

          <Section title="2. KliffRtcService — reusable service class">
            <CodeBlock lang="php" code={`<?php
// app/Services/KliffRtcService.php

namespace App\\Services;

use Illuminate\\Support\\Facades\\Http;

class KliffRtcService
{
    private string $baseUrl;
    private string $appId;
    private string $credential;

    public function __construct()
    {
        $this->baseUrl    = rtrim(config('services.kliff_rtc.url'), '/');
        $this->appId      = config('services.kliff_rtc.app_id');
        $this->credential = config('services.kliff_rtc.credential');
    }

    /**
     * Create an RTC session. Returns session_id and room_name.
     */
    public function createSession(
        string $externalRoomId,
        string $roomType,       // one_to_one | group_call | voice_room | pk_battle | broadcast
        string $hostUserId,
        int    $maxParticipants = 50,
        ?string $idempotencyKey = null,
    ): array {
        $response = Http::withToken($this->credential)
            ->post("{$this->baseUrl}/sessions", array_filter([
                'app_id'           => $this->appId,
                'external_room_id' => $externalRoomId,
                'room_type'        => $roomType,
                'host_user_id'     => $hostUserId,
                'max_participants' => $maxParticipants,
                'idempotency_key'  => $idempotencyKey,
            ]));

        $response->throw();   // throws on 4xx/5xx
        return $response->json();
        // {session_id, room_name, status, created_at}
    }

    /**
     * Issue a short-lived room token for one participant.
     * Returns token, server_url, expires_at.
     */
    public function issueToken(
        string $sessionId,
        string $userId,
        string $role,          // host | co_host | moderator | guest | viewer
        string $displayName = '',
    ): array {
        $response = Http::withToken($this->credential)
            ->post("{$this->baseUrl}/sessions/{$sessionId}/token", array_filter([
                'user_id'      => $userId,
                'role'         => $role,
                'display_name' => $displayName ?: null,
            ]));

        $response->throw();
        return $response->json();
        // {token, server_url, expires_at}
    }
}`} />
          </Section>

          <Section title="3. Register in config/services.php">
            <CodeBlock lang="php" code={`// config/services.php
'kliff_rtc' => [
    'url'        => env('KLIFF_API_URL'),
    'app_id'     => env('KLIFF_APP_ID'),
    'credential' => env('KLIFF_CREDENTIAL'),
],`} />
          </Section>

          <Section title="4. Controller — full call flow">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              The Flutter app calls your Laravel API once to start the call; Laravel creates the session and returns a token for the host. The same <code style={{ fontFamily: "var(--font-mono)" }}>joinCall</code> endpoint is then called by each additional participant.
            </p>
            <CodeBlock lang="php" code={`<?php
// app/Http/Controllers/CallController.php

namespace App\\Http\\Controllers;

use App\\Services\\KliffRtcService;
use Illuminate\\Http\\Request;

class CallController extends Controller
{
    public function __construct(private KliffRtcService $kliff) {}

    /**
     * POST /api/calls/start
     * Called by the host. Creates session + issues host token.
     */
    public function start(Request $request): \\Illuminate\\Http\\JsonResponse
    {
        $request->validate([
            'room_id'    => 'required|string|max:200',
            'room_type'  => 'required|in:one_to_one,group_call,voice_room,pk_battle,broadcast',
        ]);

        $user    = $request->user();
        $session = $this->kliff->createSession(
            externalRoomId: $request->room_id,
            roomType:       $request->room_type,
            hostUserId:     (string) $user->id,
            idempotencyKey: "start-{$request->room_id}-{$user->id}",
        );

        $tokenData = $this->kliff->issueToken(
            sessionId:   $session['session_id'],
            userId:      (string) $user->id,
            role:        'host',
            displayName: $user->name,
        );

        // Persist session_id so other participants can join later
        // e.g.: Room::updateOrCreate(['external_id' => $request->room_id], ['kliff_session_id' => $session['session_id']]);

        return response()->json([
            'session_id' => $session['session_id'],
            'token'      => $tokenData['token'],
            'server_url' => $tokenData['server_url'],
            'expires_at' => $tokenData['expires_at'],
        ]);
    }

    /**
     * POST /api/calls/{sessionId}/join
     * Called by every participant after the host has started the session.
     */
    public function join(Request $request, string $sessionId): \\Illuminate\\Http\\JsonResponse
    {
        $request->validate(['role' => 'sometimes|in:guest,viewer,moderator']);

        $user      = $request->user();
        $tokenData = $this->kliff->issueToken(
            sessionId:   $sessionId,
            userId:      (string) $user->id,
            role:        $request->input('role', 'guest'),
            displayName: $user->name,
        );

        return response()->json([
            'token'      => $tokenData['token'],
            'server_url' => $tokenData['server_url'],
            'expires_at' => $tokenData['expires_at'],
        ]);
    }
}`} />
          </Section>

          <Section title="5. Routes">
            <CodeBlock lang="php" code={`// routes/api.php
use App\\Http\\Controllers\\CallController;

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/calls/start',               [CallController::class, 'start']);
    Route::post('/calls/{sessionId}/join',    [CallController::class, 'join']);
});`} />
          </Section>

          <Section title="6. Webhook handler">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Configure your webhook URL in Admin → Apps → your app → Edit. Kliff RTC sends a <code style={{ fontFamily: "var(--font-mono)" }}>POST</code> with an HMAC-SHA256 signature in the <code style={{ fontFamily: "var(--font-mono)" }}>X-Kliff-Signature</code> header. Add your webhook secret to <code style={{ fontFamily: "var(--font-mono)" }}>.env</code>:
            </p>
            <CodeBlock lang="env" code={`KLIFF_WEBHOOK_SECRET=your_webhook_secret_from_admin_panel`} />
            <div style={{ marginTop: 16 }}>
              <CodeBlock lang="php" code={`<?php
// app/Http/Controllers/KliffWebhookController.php

namespace App\\Http\\Controllers;

use Illuminate\\Http\\Request;

class KliffWebhookController extends Controller
{
    public function handle(Request $request): \\Illuminate\\Http\\Response
    {
        // Verify HMAC-SHA256 signature
        $secret    = config('services.kliff_rtc.webhook_secret');
        $signature = $request->header('X-Kliff-Signature', '');
        $expected  = 'sha256=' . hash_hmac('sha256', $request->getContent(), $secret);

        if (! hash_equals($expected, $signature)) {
            return response('Forbidden', 403);
        }

        $event = $request->json()->all();

        match ($event['event'] ?? '') {
            'room.started'     => $this->onRoomStarted($event),
            'room.ended'       => $this->onRoomEnded($event),
            'participant.join' => $this->onParticipantJoin($event),
            'participant.left' => $this->onParticipantLeft($event),
            default            => null,
        };

        return response('OK', 200);
    }

    private function onRoomStarted(array $event): void
    {
        // $event['session_id'], $event['room_name'], $event['started_at']
    }

    private function onRoomEnded(array $event): void
    {
        // $event['session_id'], $event['duration_secs'], $event['ended_at']
    }

    private function onParticipantJoin(array $event): void
    {
        // $event['session_id'], $event['user_id'], $event['role'], $event['joined_at']
    }

    private function onParticipantLeft(array $event): void
    {
        // $event['session_id'], $event['user_id'], $event['duration_secs']
    }
}`} />
            </div>
            <div style={{ marginTop: 12 }}>
              <CodeBlock lang="php" code={`// routes/api.php — exempt webhook from CSRF/auth
Route::post('/webhooks/kliff', [KliffWebhookController::class, 'handle'])
    ->withoutMiddleware(['auth:sanctum', \\Illuminate\\Foundation\\Http\\Middleware\\VerifyCsrfToken::class]);`} />
            </div>
            <div style={{ marginTop: 12 }}>
              <CodeBlock lang="env" code={`KLIFF_WEBHOOK_SECRET=your_webhook_secret_from_admin_panel`} />
            </div>
          </Section>

          <Section title="7. Flutter side — call your Laravel API">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              The Flutter client only talks to <em>your</em> Laravel backend — never to Kliff RTC directly. Use <code style={{ fontFamily: "var(--font-mono)" }}>KliffTokenClient</code> which wraps the two HTTP calls for you.
            </p>
            <CodeBlock lang="dart" code={`import 'package:kliff_rtc/kliff_rtc.dart';

// KliffTokenClient calls your Laravel backend (which calls Kliff RTC)
final client = KliffTokenClient(
  baseUrl: 'https://your-laravel-api.com',
  appCredential: 'kliff_live_YOUR_CREDENTIAL',
);

// Creates session + issues host token in one call
final bundle = await client.createSession(
  externalRoomId: 'room-123',
  roomType: KliffRoomType.groupCall,
  hostUserId: currentUser.id,
  identity: currentUser.id,
  role: KliffRole.host,
  displayName: currentUser.name,
);

// Join room using the token bundle
final engine = KliffRtcEngine();
final room = await engine.joinRoom(KliffRoomConfig(
  bundle: bundle,          // contains serverUrl + token + sessionId
  identity: currentUser.id,
  displayName: currentUser.name,
  role: KliffRole.host,
  roomType: KliffRoomType.groupCall,
));

// Render local video
KliffVideoView(participant: room.localParticipant, mirror: true)`} />
          </Section>
        </div>
      )}

      {/* ── Webhooks tab ── */}
      {activeTab === "webhooks" && (
        <div>
          <div className="alert alert-info" style={{ marginBottom: 24 }}>
            <Globe size={15} style={{ flexShrink: 0 }} />
            <span>Kliff RTC receives media server webhook events, stores them durably, and reconciles any that failed inline — every 2 minutes automatically.</span>
          </div>

          <Section title="How the webhook pipeline works">
            <CodeBlock lang="text" code={`Kliff RTC media server
  │  POST /webhooks/rtc   (JWT-signed)
  ▼
Kliff RTC Control API
  ├─ Verify signature (RTC_API_KEY + RTC_API_SECRET)
  ├─ Store event in webhook_events table (deduplicated by event_id)
  ├─ Process inline → update sessions / participants / egress_jobs
  │   └─ if inline processing fails → stored for reconciliation
  │
  └─ Background reconciler (every 2 min)
       ├─ Retries up to 5 times with last_error tracking
       └─ Dead-letters events that exceed max retries`} />
          </Section>

          <Section title="Step 1 — Set RTC credentials in .env">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Kliff RTC verifies every incoming webhook using your RTC API key/secret. No separate webhook secret is needed — the same key pair used by the media server is used to verify signatures.
            </p>
            <CodeBlock lang="env" code={`# .env
RTC_API_KEY=devkey
RTC_API_SECRET=devsecretchanegme32charsmin00000
# The media server signs webhooks with this key — the control API verifies them automatically`} />
          </Section>

          <Section title="Step 2 — Configure the media server to send webhooks">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Add a <code style={{ fontFamily: "var(--font-mono)" }}>webhook</code> block to your media server config file (<code style={{ fontFamily: "var(--font-mono)" }}>rtc-server.dev.yaml</code> for dev, <code style={{ fontFamily: "var(--font-mono)" }}>rtc-server.prod.yaml</code> for production):
            </p>
            <CodeBlock lang="yaml" code={`# infrastructure/rtc/rtc-server.dev.yaml
webhook:
  urls:
    - http://control-api:8080/webhooks/rtc   # container-to-container inside docker network
  api_key: devkey   # must match RTC_API_KEY`} />
            <p style={{ margin: "12px 0 0", fontSize: 13, color: "var(--text-muted)", lineHeight: 1.7 }}>
              For production, replace <code style={{ fontFamily: "var(--font-mono)" }}>http://control-api:8080</code> with your public Control API URL.
            </p>
          </Section>

          <Section title="Webhook event types">
            <div className="panel">
              <table>
                <thead><tr><th>Event</th><th>Trigger</th><th>Action taken</th></tr></thead>
                <tbody>
                  {[
                    ["room_started",        "Media room becomes active",            "session.status → active, started_at set"],
                    ["room_finished",       "All participants left, room closed",   "session.status → ended, ended_at set, in-flight egress aborted"],
                    ["participant_joined",  "User joined the room",                 "participant_sessions row created, audit event logged"],
                    ["participant_left",    "User left the room",                   "participant_sessions duration_secs updated, audit event logged"],
                    ["track_published",     "Participant started publishing",       "session.updated_at touched"],
                    ["track_unpublished",   "Participant stopped publishing",       "session.updated_at touched"],
                    ["egress_started",      "Recording / stream job started",      "egress_jobs status → active"],
                    ["egress_updated",      "Egress job status changed",           "egress_jobs status synced"],
                    ["egress_ended",        "Recording / stream job finished",     "egress_jobs status → complete, output_url stored"],
                  ].map(([event, trigger, action]) => (
                    <tr key={event}>
                      <td className="mono" style={{ color: "var(--accent)" }}>{event}</td>
                      <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{trigger}</td>
                      <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Monitoring webhook queue health">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              The Admin panel → Webhooks page shows all events, their processing status, retry counts, and errors. Use these API endpoints to monitor or trigger reconciliation:
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <div className="form-label" style={{ marginBottom: 6 }}>Queue status (last 24 h)</div>
                <CodeBlock code={`GET /api/v1/admin/webhooks/queue-status
# returns:
{
  "processed": 1420,
  "pending": 2,
  "dead_lettered": 0,
  "stalled": 0,
  "total": 1422
}`} />
              </div>
              <div>
                <div className="form-label" style={{ marginBottom: 6 }}>Manual reconcile trigger</div>
                <CodeBlock code={`POST /api/v1/admin/webhooks/reconcile
# returns:
{
  "processed": 2,
  "failed": 0,
  "deadLettered": 0,
  "total": 2
}`} />
              </div>
            </div>
          </Section>

          <Section title="Dead-lettered events">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Events that fail more than <strong style={{ color: "var(--text)" }}>5 times</strong> are marked <code style={{ fontFamily: "var(--font-mono)" }}>failed_at</code> and skipped by the reconciler. You can inspect and re-queue them from the Webhooks page, or via the API:
            </p>
            <CodeBlock code={`# List dead-lettered events
GET /api/v1/admin/webhooks?failed=true

# Re-queue a single event (resets retry_count to 0)
POST /api/v1/admin/webhooks/:id/requeue`} />
          </Section>

          <Section title="Webhook signature verification">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Webhook payloads are signed using JWT with your RTC API key pair. The Control API verifies the signature automatically on every incoming event — no manual HMAC check is needed on your end.
            </p>
            <CodeBlock lang="env" code={`# Kliff RTC verifies signatures automatically using:
RTC_API_KEY=your-api-key
RTC_API_SECRET=your-api-secret
# No separate webhook secret required — the same key pair handles everything`} />
          </Section>
        </div>
      )}

      {/* ── Postman tab ── */}
      {activeTab === "postman" && (
        <div>
          <div className="alert alert-info" style={{ marginBottom: 24 }}>
            <Download size={15} style={{ flexShrink: 0 }} />
            <span>
              Two options: <strong style={{ color: "var(--text)" }}>Postman collection</strong> (pre-built, with auto-save scripts and collection variables) or the raw <strong style={{ color: "var(--text)" }}>OpenAPI spec</strong> for any HTTP client.
            </span>
          </div>

          <Section title="Option A — Native Postman collection (recommended)">
            <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              The collection covers every endpoint, auto-saves <code style={{ fontFamily: "var(--font-mono)" }}>session_id</code> and <code style={{ fontFamily: "var(--font-mono)" }}>admin_token</code> from responses, and includes pre-configured collection variables.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header"><h2>Import steps</h2></div>
                <div className="panel-body">
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: "var(--text-muted)", lineHeight: 2.1 }}>
                    <li>Download <code style={{ fontFamily: "var(--font-mono)" }}>kliff-rtc.postman_collection.json</code></li>
                    <li>Open Postman → <strong style={{ color: "var(--text)" }}>Import</strong></li>
                    <li>Drag the file in and click <strong style={{ color: "var(--text)" }}>Import</strong></li>
                    <li>Open <strong style={{ color: "var(--text)" }}>Kliff RTC — Control API</strong> → Edit → Variables</li>
                    <li>Set <code style={{ fontFamily: "var(--font-mono)" }}>base_url</code> and <code style={{ fontFamily: "var(--font-mono)" }}>app_credential</code></li>
                    <li>Run <strong style={{ color: "var(--text)" }}>Admin Auth → Login</strong> first (saves token)</li>
                    <li>Run <strong style={{ color: "var(--text)" }}>Sessions → Create session</strong> (saves session_id)</li>
                  </ol>
                </div>
              </div>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header"><h2>Collection variables</h2></div>
                <div className="panel-body" style={{ paddingTop: 8 }}>
                  <table>
                    <thead><tr><th>Variable</th><th>Auto-set?</th><th>Description</th></tr></thead>
                    <tbody>
                      {[
                        ["base_url",       "—",    "API host (default: localhost:8080)"],
                        ["app_credential", "—",    "Your kliff_live_… credential"],
                        ["admin_token",    "✓ Login", "Admin JWT from /admin/auth/login"],
                        ["session_id",     "✓ Create session", "Session ID for token requests"],
                        ["room_name",      "✓ Create session", "Room name for room operations"],
                      ].map(([k, auto, desc]) => (
                        <tr key={k}>
                          <td className="mono" style={{ color: "var(--accent)", fontSize: 12 }}>{`{{${k}}}`}</td>
                          <td style={{ color: auto === "—" ? "var(--text-dim)" : "var(--green)", fontSize: 12 }}>{auto}</td>
                          <td style={{ color: "var(--text-muted)", fontSize: 12 }}>{desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <SubSection title="Endpoints covered">
              <div className="panel">
                <table>
                  <thead><tr><th>Folder</th><th>Requests</th></tr></thead>
                  <tbody>
                    {[
                      ["Health",                   "GET /health"],
                      ["Sessions",                 "Create session, Create (idempotent), Issue token (host / viewer / co_host)"],
                      ["Admin — Auth",             "Login (saves admin_token), Me"],
                      ["Admin — Applications",     "List, Create"],
                      ["Admin — Rooms",            "List active, Get room, List participants, Remove participant, End room"],
                      ["Admin — Stats & Analytics","Dashboard stats, Usage summary, Analytics"],
                      ["Admin — Media Nodes",      "List nodes"],
                      ["Admin — Egress",           "List jobs, Start recording"],
                      ["Admin — Audit Log",        "List audit events"],
                      ["Admin — Webhooks",         "List configs, Create webhook"],
                      ["Internal",                 "POST /webhooks/reconcile"],
                      ["Test Room",                "Generate test token"],
                    ].map(([folder, reqs]) => (
                      <tr key={folder}>
                        <td style={{ fontWeight: 600, fontSize: 12.5 }}>{folder}</td>
                        <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{reqs}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SubSection>
          </Section>

          <Section title="Option B — OpenAPI spec (Insomnia / Bruno / Swagger)">
            <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Import the live OpenAPI 3.0 spec directly into any HTTP client.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header"><h2>URL import (live)</h2></div>
                <div className="panel-body">
                  <p style={{ margin: "0 0 10px", fontSize: 13, color: "var(--text-muted)" }}>Import → Link → paste URL:</p>
                  <CodeBlock code={`${API_BASE.replace("/api/v1", "")}/docs/json`} />
                </div>
              </div>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header"><h2>File download</h2></div>
                <div className="panel-body">
                  <p style={{ margin: "0 0 10px", fontSize: 13, color: "var(--text-muted)" }}>Download then drag into Postman/Insomnia:</p>
                  <a href={`${API_BASE}/docs/json`} download="kliff-rtc-openapi.json" className="btn btn-primary btn-sm">
                    <Download size={13} /> Download OpenAPI spec
                  </a>
                </div>
              </div>
            </div>
          </Section>

          <Section title="Quick test with curl">
            <SubSection title="Create a session">
              <CodeBlock code={`curl -X POST ${API_BASE}/sessions \\
  -H "Authorization: Bearer kliff_<credential>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "app_id": "<your-app-id>",
    "external_room_id": "test-room-1",
    "room_type": "group_call",
    "host_user_id": "user-001"
  }'`} />
            </SubSection>
            <SubSection title="Issue a token">
              <CodeBlock code={`curl -X POST ${API_BASE}/sessions/<session_id>/token \\
  -H "Authorization: Bearer kliff_<credential>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "user_id": "user-002",
    "role": "guest",
    "display_name": "Bob"
  }'`} />
            </SubSection>
            <SubSection title="Verify an outbound webhook">
              <CodeBlock code={`# X-Kliff-Signature: sha256=<hmac>
# Verify: HMAC-SHA256(request_body, endpoint_secret)
import hmac, hashlib
sig = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
assert hmac.compare_digest(sig, request.headers["X-Kliff-Signature"])`} />
            </SubSection>
            <SubSection title="Trigger webhook reconcile">
              <CodeBlock code={`curl -X POST ${API_BASE}/webhooks/reconcile \\
  -H "Authorization: Bearer <admin_token>"
# Returns: { "processed": N, "failed": 0, "deadLettered": 0, "total": N }`} />
            </SubSection>
          </Section>
        </div>
      )}
    </div>
  );
}
