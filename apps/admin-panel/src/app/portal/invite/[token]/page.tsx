// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useParams } from "next/navigation";
import { Radio, AlertCircle, CheckCircle } from "lucide-react";
import { getInviteInfo, acceptInvite } from "@/lib/client-auth";

export default function AcceptInvitePage() {
  const router = useRouter();
  const { token } = useParams() as { token: string };
  const [info, setInfo]           = useState<{ name: string; email: string } | null>(null);
  const [invalid, setInvalid]     = useState(false);
  const [password, setPassword]   = useState("");
  const [confirm, setConfirm]     = useState("");
  const [error, setError]         = useState<string | null>(null);
  const [loading, setLoading]     = useState(false);
  const [done, setDone]           = useState(false);

  useEffect(() => {
    getInviteInfo(token).then(setInfo).catch(() => setInvalid(true));
  }, [token]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) { setError("Passwords do not match"); return; }
    if (password.length < 8)  { setError("Password must be at least 8 characters"); return; }
    setError(null); setLoading(true);
    try {
      await acceptInvite(token, password);
      setDone(true);
      setTimeout(() => router.push("/portal/dashboard"), 1500);
    } catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }

  if (invalid) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 400 }}>
        <AlertCircle size={40} style={{ color: "var(--red)", marginBottom: 16 }} />
        <h2 style={{ margin: "0 0 8px" }}>Invalid invite link</h2>
        <p style={{ color: "var(--text-muted)" }}>This invite link is invalid or has expired. Please contact your account manager for a new one.</p>
      </div>
    </div>
  );

  if (!info) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <span className="spinner" style={{ width: 28, height: 28 }} />
    </div>
  );

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: 24, background: "radial-gradient(ellipse 80% 60% at 50% -20%, rgba(59,130,246,0.08) 0%, transparent 70%)" }}>
      <div style={{ width: "100%", maxWidth: 420 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 36, justifyContent: "center" }}>
          <div style={{ width: 42, height: 42, background: "var(--accent)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Radio size={20} color="white" strokeWidth={2.5} />
          </div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>Kliff RTC</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Client Portal</div>
          </div>
        </div>
        <div style={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 14, padding: "32px 28px" }}>
          {done ? (
            <div style={{ textAlign: "center", padding: "16px 0" }}>
              <CheckCircle size={40} style={{ color: "var(--green)", marginBottom: 12 }} />
              <h2 style={{ margin: "0 0 6px" }}>Welcome, {info.name}!</h2>
              <p style={{ color: "var(--text-muted)", margin: 0 }}>Redirecting to your portal…</p>
            </div>
          ) : (
            <>
              <h1 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700 }}>Set your password</h1>
              <p style={{ margin: "0 0 24px", fontSize: 13, color: "var(--text-muted)" }}>
                Welcome, <strong>{info.name}</strong>! You were invited to Kliff RTC as <span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{info.email}</span>.
              </p>

              {error && <div className="alert alert-error"><AlertCircle size={14} style={{ flexShrink: 0 }} /> {error}</div>}

              <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: 14 }}>
                  <label className="form-label">New password (min. 8 characters)</label>
                  <input type="password" required minLength={8} className="form-input"
                    value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" />
                </div>
                <div style={{ marginBottom: 24 }}>
                  <label className="form-label">Confirm password</label>
                  <input type="password" required className="form-input"
                    value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" />
                </div>
                <button type="submit" className="btn btn-primary" disabled={loading}
                  style={{ width: "100%", justifyContent: "center", padding: "10px 16px", fontSize: 14 }}>
                  {loading ? <><span className="spinner" /> Activating…</> : "Activate account"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
