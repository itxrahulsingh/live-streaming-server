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

const BASE_URL = "https://your-api-host.com/api/v1";

const SDKS = [
  {
    platform: "Flutter / Dart",
    icon: <Smartphone size={18} />,
    pkg: "livekit_client",
    install: "flutter pub add livekit_client",
    docs: "https://pub.dev/packages/livekit_client",
    repo: "https://github.com/livekit/client-sdk-flutter",
    color: "#54c5f8",
  },
  {
    platform: "iOS / Swift",
    icon: <Smartphone size={18} />,
    pkg: "LiveKit",
    install: "// Swift Package Manager\n.package(url: \"https://github.com/livekit/client-sdk-swift.git\", from: \"2.0.0\")",
    docs: "https://docs.livekit.io/client-sdk-swift/documentation/livekit/",
    repo: "https://github.com/livekit/client-sdk-swift",
    color: "#f05138",
  },
  {
    platform: "Android / Kotlin",
    icon: <Smartphone size={18} />,
    pkg: "io.livekit:livekit-android",
    install: "// build.gradle.kts\nimplementation(\"io.livekit:livekit-android:2.+\")",
    docs: "https://docs.livekit.io/client-sdk-android/",
    repo: "https://github.com/livekit/client-sdk-android",
    color: "#3ddc84",
  },
  {
    platform: "React / Web",
    icon: <Globe size={18} />,
    pkg: "@livekit/components-react",
    install: "npm install @livekit/components-react livekit-client",
    docs: "https://docs.livekit.io/reference/components/react/",
    repo: "https://github.com/livekit/components-js",
    color: "#3b82f6",
  },
  {
    platform: "JavaScript / Vanilla",
    icon: <Globe size={18} />,
    pkg: "livekit-client",
    install: "npm install livekit-client",
    docs: "https://docs.livekit.io/client-sdk-js/",
    repo: "https://github.com/livekit/client-sdk-js",
    color: "#f7df1e",
  },
  {
    platform: "React Native",
    icon: <Layers size={18} />,
    pkg: "@livekit/react-native",
    install: "npm install @livekit/react-native livekit-client",
    docs: "https://docs.livekit.io/client-sdk-react-native/",
    repo: "https://github.com/livekit/client-sdk-react-native",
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
  const [activeTab, setActiveTab] = useState<"guide" | "sdks" | "postman">("guide");

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Developer docs</h1>
          <div className="subtitle">Integration guide for mobile apps, web clients, and backend servers</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <a
            href="http://localhost:8080/docs"
            target="_blank"
            rel="noreferrer"
            className="btn btn-ghost btn-sm"
          >
            <ExternalLink size={13} /> Swagger UI
          </a>
          <a
            href="http://localhost:8080/docs/json"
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
          { id: "guide",   label: "Integration guide", icon: <Code2 size={14} /> },
          { id: "sdks",    label: "SDKs & packages",   icon: <Layers size={14} /> },
          { id: "postman", label: "Postman / testing",  icon: <Download size={14} /> },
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
              Your mobile/web client <strong style={{ color: "var(--text)" }}>never calls the Kliff API directly</strong> — it only receives the token and LiveKit URL from your backend, then connects using the LiveKit SDK.
            </p>
            <CodeBlock lang="text" code={`Client app  →  Your backend  →  POST /api/v1/sessions       (create session)
                           →  POST /api/v1/sessions/:id/token  (issue token per user)
Client app  ←  Your backend  ←  { token, livekit_url }
Client app  →  LiveKit SDK connect(livekit_url, token)         (join room)`} />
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
  "livekit_room_name": "group_call-aBcDeFgH",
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
  "livekit_url": "wss://your-livekit-host:7880",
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

          <Section title="Step 3 — Connect with the LiveKit SDK">
            <SubSection title="Flutter">
              <CodeBlock lang="dart" code={`import 'package:livekit_client/livekit_client.dart';

final room = Room();
await room.connect(
  livekitUrl,   // from token response
  token,        // from token response
  roomOptions: const RoomOptions(adaptiveStream: true),
);`} />
            </SubSection>
            <SubSection title="iOS (Swift)">
              <CodeBlock lang="swift" code={`import LiveKit

let room = Room()
try await room.connect(livekitUrl, token: token)`} />
            </SubSection>
            <SubSection title="Android (Kotlin)">
              <CodeBlock lang="kotlin" code={`val room = LiveKit.create(applicationContext)
room.connect(livekitUrl, token)`} />
            </SubSection>
            <SubSection title="Web (React)">
              <CodeBlock lang="tsx" code={`import { LiveKitRoom, VideoConference } from '@livekit/components-react';

<LiveKitRoom serverUrl={livekitUrl} token={token} connect>
  <VideoConference />
</LiveKitRoom>`} />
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
            Kliff RTC uses <strong style={{ color: "var(--text)" }}>LiveKit</strong> as its media engine. Use the official LiveKit SDKs — they are open-source, production-ready, and work directly with the token and URL returned by our API.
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
                  <div style={{ display: "flex", gap: 8 }}>
                    <a href={sdk.docs} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                      <ExternalLink size={12} /> Docs
                    </a>
                    <a href={sdk.repo} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                      <ExternalLink size={12} /> GitHub
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Postman tab ── */}
      {activeTab === "postman" && (
        <div>
          <Section title="Import into Postman">
            <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              The API exposes an OpenAPI 3.0 spec. Import it directly into Postman, Insomnia, Bruno, or any HTTP client.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24 }}>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header"><h2>Postman — URL import</h2></div>
                <div className="panel-body">
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: "var(--text-muted)", lineHeight: 2 }}>
                    <li>Open Postman → <strong style={{ color: "var(--text)" }}>Import</strong></li>
                    <li>Choose <strong style={{ color: "var(--text)" }}>Link</strong></li>
                    <li>Paste the URL below</li>
                    <li>Click <strong style={{ color: "var(--text)" }}>Continue → Import</strong></li>
                  </ol>
                  <div style={{ marginTop: 12 }}>
                    <CodeBlock code="http://localhost:8080/docs/json" />
                  </div>
                </div>
              </div>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header"><h2>File import</h2></div>
                <div className="panel-body">
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: "var(--text-muted)", lineHeight: 2 }}>
                    <li>Download the spec file using the button above</li>
                    <li>Open Postman → <strong style={{ color: "var(--text)" }}>Import</strong></li>
                    <li>Drag the <code style={{ fontFamily: "var(--font-mono)" }}>.json</code> file in</li>
                    <li>Click <strong style={{ color: "var(--text)" }}>Import</strong></li>
                  </ol>
                  <div style={{ marginTop: 12 }}>
                    <a href="http://localhost:8080/docs/json" download="kliff-rtc-openapi.json" className="btn btn-primary btn-sm">
                      <Download size={13} /> Download kliff-rtc-openapi.json
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </Section>

          <Section title="Postman environment variables">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)" }}>
              Set these in a Postman environment after importing:
            </p>
            <div className="panel">
              <table>
                <thead><tr><th>Variable</th><th>Value</th></tr></thead>
                <tbody>
                  {[
                    ["base_url",    "http://localhost:8080/api/v1"],
                    ["credential",  "kliff_<your_app_credential>"],
                    ["app_id",      "<your_app_uuid_from_admin>"],
                    ["session_id",  "(filled after Create Session call)"],
                  ].map(([k, v]) => (
                    <tr key={k}>
                      <td className="mono" style={{ color: "var(--accent)" }}>{`{{${k}}}`}</td>
                      <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Quick test with curl">
            <SubSection title="Create a session">
              <CodeBlock code={`curl -X POST http://localhost:8080/api/v1/sessions \\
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
              <CodeBlock code={`curl -X POST http://localhost:8080/api/v1/sessions/<session_id>/token \\
  -H "Authorization: Bearer kliff_<credential>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "user_id": "user-002",
    "role": "guest",
    "display_name": "Bob"
  }'`} />
            </SubSection>
          </Section>
        </div>
      )}
    </div>
  );
}
