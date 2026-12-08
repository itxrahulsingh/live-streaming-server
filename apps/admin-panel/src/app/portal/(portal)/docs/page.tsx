// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState } from "react";
import { BookOpen, Copy, Check, Download, ExternalLink, Code2, Layers, Smartphone, Globe } from "lucide-react";

const BASE = process.env.NEXT_PUBLIC_CONTROL_API_URL || "http://localhost:8080";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); }}
      className="btn btn-ghost btn-sm" style={{ position: "absolute", top: 8, right: 8 }}>
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}

function CodeBlock({ code }: { code: string }) {
  return (
    <div style={{ position: "relative" }}>
      <pre style={{ margin: 0, padding: "14px 16px", paddingRight: 48, background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12.5, lineHeight: 1.65, fontFamily: "var(--font-mono)", color: "#e6edf3", overflowX: "auto", whiteSpace: "pre" }}>
        <code>{code}</code>
      </pre>
      <CopyButton text={code} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 32 }}>
      <h2 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 700 }}>{title}</h2>
      {children}
    </div>
  );
}

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <h3 style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>{title}</h3>
      {children}
    </div>
  );
}

type TabId = "guide" | "sdks" | "webhooks";

export default function PortalDocsPage() {
  const [tab, setTab] = useState<TabId>("guide");

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10, margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
            <BookOpen size={20} style={{ color: "var(--accent)" }} /> API Docs
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
            Integration guide for your apps.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <a href={`${BASE}/docs`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
            <ExternalLink size={13} /> Swagger UI
          </a>
          <a href={`${BASE}/docs/json`} download="kliff-rtc-openapi.json" className="btn btn-primary btn-sm">
            <Download size={13} /> OpenAPI spec
          </a>
        </div>
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 28, borderBottom: "1px solid var(--border)" }}>
        {([
          { id: "guide" as TabId,    label: "Integration guide",  icon: <Code2 size={14} /> },
          { id: "sdks" as TabId,     label: "SDKs",               icon: <Layers size={14} /> },
          { id: "webhooks" as TabId, label: "Webhooks",           icon: <Globe size={14} /> },
        ]).map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className="btn btn-ghost btn-sm"
            style={{ borderBottom: tab === t.id ? "2px solid var(--accent)" : "2px solid transparent", borderRadius: "6px 6px 0 0", color: tab === t.id ? "var(--accent)" : "var(--text-muted)" }}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {tab === "guide" && (
        <div>
          <div className="alert alert-info" style={{ marginBottom: 24 }}>
            <Code2 size={15} style={{ flexShrink: 0 }} />
            <span>Get your API key and secret from <strong>My Apps</strong>. Keep the secret on your server — never expose it to mobile or browser clients.</span>
          </div>

          <Section title="Architecture">
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
              Your backend calls the Kliff RTC Control API to create sessions and issue tokens. Your client app connects using the Kliff SDK with that token — it never calls the Control API directly.
            </p>
            <CodeBlock code={`Client app  →  Your backend  →  POST /api/v1/sessions            (create session)
                           →  POST /api/v1/sessions/:id/token  (issue token per user)
Client app  ←  Your backend  ←  { token, server_url }
Client app  →  KliffRoom.connect(server_url, token)              (join room)`} />
          </Section>

          <Section title="Authentication">
            <CodeBlock code={`Authorization: Bearer <your_api_key>:<your_api_secret>`} />
            <p style={{ margin: "12px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
              Or concatenate as a credential: <code style={{ fontFamily: "var(--font-mono)" }}>kliff_live_KEY:SECRET</code> — your app&#39;s credential prefix is shown in the My Apps page.
            </p>
          </Section>

          <Section title="Step 1 — Create a session (backend)">
            <SubSection title="Request">
              <CodeBlock code={`POST https://your-api-host/api/v1/sessions
Authorization: Bearer <credential>
Content-Type: application/json

{
  "app_id": "your-app-uuid",
  "external_room_id": "chat-room-123",
  "room_type": "group_call",
  "host_user_id": "user-456",
  "max_participants": 50
}`} />
            </SubSection>
            <SubSection title="Response">
              <CodeBlock code={`{
  "session_id": "019xxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "room_name":  "group_call-aBcDeFgH",
  "status":     "pending",
  "created_at": "2026-12-02T07:00:00.000Z"
}`} />
            </SubSection>
            <SubSection title="Room types">
              <div className="panel">
                <table>
                  <thead><tr><th>Value</th><th>Use case</th></tr></thead>
                  <tbody>
                    {[
                      ["one_to_one",  "1-on-1 video/voice call"],
                      ["group_call",  "Multi-party video/voice (up to max_participants)"],
                      ["voice_room",  "Audio-only room, no video"],
                      ["pk_battle",   "PK-style dual stream"],
                      ["broadcast",   "One host streams to many viewers"],
                    ].map(([v, d]) => (
                      <tr key={v}><td style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{v}</td><td style={{ color: "var(--text-muted)" }}>{d}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SubSection>
          </Section>

          <Section title="Step 2 — Issue a token per participant (backend)">
            <SubSection title="Request">
              <CodeBlock code={`POST https://your-api-host/api/v1/sessions/019xxx-xxxx/token
Authorization: Bearer <credential>
Content-Type: application/json

{
  "user_id":      "user-789",
  "role":         "guest",
  "display_name": "Alice"
}`} />
            </SubSection>
            <SubSection title="Response">
              <CodeBlock code={`{
  "token":      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "server_url": "wss://your-rtc-host:7880",
  "expires_at": "2026-12-02T08:00:00.000Z"
}`} />
            </SubSection>
            <SubSection title="Roles">
              <div className="panel">
                <table>
                  <thead><tr><th>Role</th><th>Publish</th><th>Subscribe</th><th>Use case</th></tr></thead>
                  <tbody>
                    {[
                      ["host",      "✓", "✓", "Session creator"],
                      ["co_host",   "✓", "✓", "Co-presenter"],
                      ["moderator", "✓", "✓", "Can kick/mute"],
                      ["guest",     "✓", "✓", "Regular participant"],
                      ["viewer",    "—", "✓", "Watch-only"],
                    ].map(([role, pub, sub, note]) => (
                      <tr key={role}>
                        <td style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{role}</td>
                        <td style={{ textAlign: "center", color: pub === "✓" ? "var(--green)" : "var(--text-muted)" }}>{pub}</td>
                        <td style={{ textAlign: "center", color: sub === "✓" ? "var(--green)" : "var(--text-muted)" }}>{sub}</td>
                        <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SubSection>
          </Section>

          <Section title="Step 3 — Connect with Kliff SDK (client)">
            <SubSection title="Flutter">
              <CodeBlock code={`final engine = KliffRtcEngine();
final room = await engine.joinRoom(KliffRoomConfig(
  bundle: KliffTokenBundle(serverUrl: serverUrl, token: token, sessionId: sessionId),
  identity: userId,
  role: KliffRole.host,
  roomType: KliffRoomType.groupCall,
));`} />
            </SubSection>
            <SubSection title="React">
              <CodeBlock code={`import { useKliffRoom, useKliffRoomState } from '@kliff/rtc-client/react';

const { connect, disconnect } = useKliffRoom();
const state = useKliffRoomState(room);

useEffect(() => { connect({ token, server_url, session_id }); return () => disconnect(); }, []);`} />
            </SubSection>
            <SubSection title="Vanilla JS">
              <CodeBlock code={`import { KliffRoom } from '@kliff/rtc-client';
const room = new KliffRoom();
await room.connect({ token, server_url: serverUrl, session_id }, { camera: true, microphone: true });`} />
            </SubSection>
          </Section>
        </div>
      )}

      {tab === "sdks" && (
        <div>
          <p style={{ margin: "0 0 24px", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
            Install the official Kliff RTC SDK for your platform. The SDK connects to the server using the token and server URL returned by your backend.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
            {[
              { platform: "Flutter / Dart", icon: <Smartphone size={18} />, pkg: "kliff_rtc", install: "# pubspec.yaml\ndependencies:\n  kliff_rtc: ^1.0.0", color: "#54c5f8" },
              { platform: "React / Web",    icon: <Globe size={18} />,      pkg: "@kliff/rtc-client", install: "npm install @kliff/rtc-client livekit-client", color: "#3b82f6" },
              { platform: "React Native",   icon: <Layers size={18} />,     pkg: "@kliff/rtc-react-native", install: "npm install @kliff/rtc-react-native @kliff/rtc-client", color: "#61dafb" },
              { platform: "iOS / Swift",    icon: <Smartphone size={18} />, pkg: "KliffRTC", install: '// Swift Package Manager\n.package(url: "https://your-repo/kliff-rtc-swift.git", from: "1.0.0")', color: "#f05138" },
              { platform: "Android / Kotlin", icon: <Smartphone size={18} />, pkg: "com.kliff:kliff-rtc-android", install: '// build.gradle.kts\nimplementation("com.kliff:kliff-rtc-android:1.+")', color: "#3ddc84" },
            ].map(sdk => (
              <div key={sdk.platform} className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ color: sdk.color }}>{sdk.icon}</span>
                    <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{sdk.platform}</h2>
                  </div>
                  <span className="badge badge-blue" style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{sdk.pkg}</span>
                </div>
                <div style={{ padding: "12px 20px 20px" }}>
                  <div style={{ marginBottom: 6, fontSize: 11, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Install</div>
                  <CodeBlock code={sdk.install} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "webhooks" && (
        <div>
          <div className="alert alert-info" style={{ marginBottom: 24 }}>
            <Code2 size={15} style={{ flexShrink: 0 }} />
            <span>Configure a webhook URL in <strong>My Apps → App settings</strong>. We sign every request with HMAC-SHA256 using your webhook secret.</span>
          </div>

          <Section title="Verifying webhook signatures">
            <CodeBlock code={`// Laravel — verify before processing
$rawBody    = $request->getContent();
$signature  = $request->header('X-Kliff-Signature');
$expected   = 'sha256=' . hash_hmac('sha256', $rawBody, config('services.kliff_rtc.webhook_secret'));

if (!hash_equals($expected, $signature)) {
    return response()->json(['error' => 'Invalid signature'], 401);
}`} />
          </Section>

          <Section title="Event types">
            <div className="panel">
              <table>
                <thead><tr><th>Event</th><th>When</th></tr></thead>
                <tbody>
                  {[
                    ["session.started",           "First participant joins a pending session"],
                    ["session.ended",             "Session ends (host ends it or last participant leaves)"],
                    ["participant.joined",        "A participant connects to the room"],
                    ["participant.left",          "A participant disconnects"],
                    ["usage.participant_minute",  "Per-participant billing event on leave"],
                    ["egress.started",            "Recording or stream egress begins"],
                    ["egress.ended",              "Recording egress ends — includes file URL"],
                  ].map(([ev, desc]) => (
                    <tr key={ev}>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{ev}</td>
                      <td style={{ color: "var(--text-muted)", fontSize: 13 }}>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Event payload shape">
            <CodeBlock code={`{
  "event":      "session.ended",
  "session_id": "019xxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "room_name":  "group_call-aBcDeFgH",
  "app_id":     "your-app-uuid",
  "occurred_at": "2026-12-02T07:45:12.000Z",
  // event-specific fields below...
}`} />
          </Section>

          <Section title="Usage billing event">
            <CodeBlock code={`{
  "event":            "usage.participant_minute",
  "session_id":       "019xxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "identity":         "user-789",
  "duration_secs":    347,
  "billable_minutes": 6,
  "occurred_at":      "2026-12-02T07:45:12.000Z"
}`} />
          </Section>

          <Section title="Laravel webhook handler">
            <CodeBlock code={`// routes/api.php
Route::post('/webhooks/kliff', [KliffWebhookController::class, 'handle']);

// app/Http/Controllers/KliffWebhookController.php
public function handle(Request $request): \\Illuminate\\Http\\JsonResponse
{
    // 1. Verify signature (see above)

    $event = $request->input('event');
    $data  = $request->json()->all();

    switch ($event) {
        case 'session.ended':
            // update call status in your DB
            break;
        case 'usage.participant_minute':
            // add to billing ledger
            $userId  = $data['identity'];
            $minutes = $data['billable_minutes'];
            break;
        case 'egress.ended':
            // save recording URL
            $url = $data['file_url'] ?? null;
            break;
    }

    return response()->json(['ok' => true]);
}`} />
          </Section>
        </div>
      )}
    </div>
  );
}
