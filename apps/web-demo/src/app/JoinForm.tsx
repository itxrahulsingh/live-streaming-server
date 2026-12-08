"use client";
// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// App Key + Secret never leave the server — this form only sends room/name/role.

import { useState, type FormEvent } from "react";
import type { SessionConfig } from "./page";

type Props = { onJoin: (cfg: SessionConfig) => void };

export default function JoinForm({ onJoin }: Props) {
  const [room,    setRoom]    = useState("");
  const [name,    setName]    = useState("");
  const [role,    setRole]    = useState("guest");
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room_name: room,
          display_name: name || "Guest",
          role,
          user_id: `user-${Date.now()}`,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? `HTTP ${res.status}`);
      }

      onJoin({
        token: data.token,
        serverUrl: data.server_url,
        displayName: name || "Guest",
        roomName: room,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  const S: Record<string, React.CSSProperties> = {
    page: {
      minHeight: "100vh", display: "flex", alignItems: "center",
      justifyContent: "center", padding: 16,
    },
    card: {
      background: "var(--bg-card)", border: "1px solid var(--border)",
      borderRadius: 16, padding: 32, width: "100%", maxWidth: 400,
      boxShadow: "0 24px 64px rgba(0,0,0,0.5)",
    },
    logo: {
      fontSize: 22, fontWeight: 700, marginBottom: 4,
      background: "linear-gradient(135deg, #6c63ff, #3ecf8e)",
      WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
    },
    sub: { color: "var(--text-muted)", fontSize: 13, marginBottom: 24 },
    label: {
      display: "block", fontSize: 12, fontWeight: 600,
      color: "var(--text-muted)", marginBottom: 6,
      textTransform: "uppercase" as const, letterSpacing: "0.05em",
    },
    field: { marginBottom: 16 },
    row: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 },
    btn: {
      width: "100%", padding: "12px 0", borderRadius: 10, fontWeight: 600,
      fontSize: 15, background: "var(--accent)", color: "#fff",
    },
    err: {
      background: "rgba(224,82,82,0.12)", border: "1px solid rgba(224,82,82,0.3)",
      borderRadius: 8, padding: "10px 12px", color: "var(--danger)",
      fontSize: 13, marginBottom: 16,
    },
    hint: {
      fontSize: 12, color: "var(--text-muted)", marginTop: 16, lineHeight: 1.6,
      padding: "10px 12px", background: "rgba(108,99,255,0.08)",
      borderRadius: 8, border: "1px solid rgba(108,99,255,0.2)",
    },
  };

  return (
    <div style={S.page}>
      <div style={S.card}>
        <div style={S.logo}>Kliff RTC</div>
        <div style={S.sub}>Live session demo</div>

        <form onSubmit={handleSubmit}>
          {error && <div style={S.err}>{error}</div>}

          <div style={S.row}>
            <div>
              <label style={S.label}>Room Name</label>
              <input
                value={room} onChange={e => setRoom(e.target.value)}
                placeholder="my-room" required
              />
            </div>
            <div>
              <label style={S.label}>Your Name</label>
              <input
                value={name} onChange={e => setName(e.target.value)}
                placeholder="Guest"
              />
            </div>
          </div>

          <div style={S.field}>
            <label style={S.label}>Role</label>
            <select value={role} onChange={e => setRole(e.target.value)}>
              <option value="host">Host</option>
              <option value="co_host">Co-host</option>
              <option value="guest">Guest</option>
              <option value="viewer">Viewer (watch only)</option>
            </select>
          </div>

          <button style={S.btn} type="submit" disabled={loading}>
            {loading ? "Joining…" : "Join Session"}
          </button>
        </form>

        <div style={S.hint}>
          Credentials are configured server-side via environment variables.<br />
          Set <code>KLIFF_APP_KEY</code>, <code>KLIFF_APP_SECRET</code>, <code>KLIFF_APP_ID</code> and <code>CONTROL_API_URL</code>.
        </div>
      </div>
    </div>
  );
}
