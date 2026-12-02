// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Radio, AlertCircle } from "lucide-react";
import { apiPost, ApiError } from "@/lib/api";
import { saveToken } from "@/lib/auth";

type LoginResponse = { token: string; expires_at: string; role: string };

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiPost<LoginResponse>("/admin/auth/login", { email, password });
      saveToken(res.token, res.expires_at);
      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Invalid email or password.");
      } else {
        setError("Login failed. Check your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "center",
      minHeight: "100vh", padding: "24px",
      background: "radial-gradient(ellipse 80% 60% at 50% -20%, rgba(59,130,246,0.08) 0%, transparent 70%)",
    }}>
      <div style={{ width: "100%", maxWidth: 400 }}>
        {/* Logo */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 36, justifyContent: "center" }}>
          <div style={{
            width: 42, height: 42, background: "var(--accent)", borderRadius: 10,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <Radio size={20} color="white" strokeWidth={2.5} />
          </div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>Kliff RTC</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Infrastructure Control Center</div>
          </div>
        </div>

        {/* Card */}
        <div style={{
          background: "var(--bg-panel)", border: "1px solid var(--border)",
          borderRadius: 14, padding: "32px 28px",
        }}>
          <h1 style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>Sign in</h1>
          <p style={{ margin: "0 0 24px", fontSize: 13, color: "var(--text-muted)" }}>
            Use your administrator credentials to access the control panel.
          </p>

          {error && (
            <div className="alert alert-error">
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 16 }}>
              <label className="form-label" htmlFor="email">Email address</label>
              <input
                id="email" type="email" required autoComplete="email"
                className="form-input"
                placeholder="admin@example.com"
                value={email} onChange={e => setEmail(e.target.value)}
              />
            </div>

            <div style={{ marginBottom: 24 }}>
              <label className="form-label" htmlFor="password">Password</label>
              <input
                id="password" type="password" required autoComplete="current-password"
                className="form-input"
                placeholder="••••••••••"
                value={password} onChange={e => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading}
              style={{ width: "100%", justifyContent: "center", padding: "10px 16px", fontSize: 14 }}>
              {loading ? <><span className="spinner" /> Signing in…</> : "Sign in"}
            </button>
          </form>
        </div>

        <p style={{ textAlign: "center", fontSize: 12, color: "var(--text-dim)", marginTop: 20 }}>
          Kliff Technologies — secure admin access only
        </p>
      </div>
    </div>
  );
}
