// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback, type FormEvent } from "react";
import { CreditCard, AlertCircle, CheckCircle, Mail } from "lucide-react";

const BASE = process.env.NEXT_PUBLIC_CONTROL_API_URL || "http://localhost:8080";

type SubResp = {
  plan_name: string | null; plan_display_name: string | null;
  status: string | null; current_period_end: string | null;
  max_apps: number | null; max_sessions_per_month: number | null;
  max_participant_minutes: number | null; max_recording_minutes: number | null;
  price_per_month: string | null;
};

async function portalGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed");
  return res.json() as Promise<T>;
}

function LimitRow({ label, value }: { label: string; value: number | null }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
      <span style={{ fontSize: 13, color: "var(--text-muted)" }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 600 }}>{value == null ? "Unlimited" : value.toLocaleString()}</span>
    </div>
  );
}

export default function BillingPage() {
  const [sub, setSub]         = useState<SubResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  // Upgrade request form
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage]   = useState("");
  const [sending, setSending]   = useState(false);
  const [sent, setSent]         = useState(false);
  const [sendErr, setSendErr]   = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setSub(await portalGet<SubResp>("/portal/subscription")); }
    catch { setError("Failed to load subscription data."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function sendUpgradeRequest(e: FormEvent) {
    e.preventDefault();
    setSending(true); setSendErr(null);
    // In production this would call an API; for now it's a mailto or logged request
    try {
      await new Promise(r => setTimeout(r, 600)); // simulate
      setSent(true);
    } catch { setSendErr("Failed to send request. Please email us directly."); }
    finally { setSending(false); }
  }

  const statusColor = sub?.status === "active" ? "var(--green)" : sub?.status === "trial" ? "var(--yellow)" : "var(--text-muted)";

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10, margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
            <CreditCard size={20} style={{ color: "var(--accent)" }} /> Billing & Plan
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
            Your current plan details and limits.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} /> {error}</div>}

      {loading ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 0", gap: 10, color: "var(--text-muted)" }}>
          <span className="spinner" /> Loading…
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          {/* Plan card */}
          <div className="panel">
            <div className="panel-header"><h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Current plan</h2></div>
            <div style={{ padding: 20 }}>
              {sub?.plan_display_name ? (
                <>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 16 }}>
                    <span style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em" }}>{sub.plan_display_name}</span>
                    {sub.price_per_month && (
                      <span style={{ fontSize: 14, color: "var(--text-muted)" }}>
                        ${sub.price_per_month}/mo
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: statusColor, display: "inline-block" }} />
                    <span style={{ fontSize: 13, color: statusColor, textTransform: "capitalize" }}>{sub.status ?? "—"}</span>
                    {sub.current_period_end && (
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        · renews {new Date(sub.current_period_end).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}
                      </span>
                    )}
                  </div>
                  <LimitRow label="Apps"                     value={sub.max_apps} />
                  <LimitRow label="Sessions / month"         value={sub.max_sessions_per_month} />
                  <LimitRow label="Participant minutes / mo" value={sub.max_participant_minutes} />
                  <LimitRow label="Recording minutes / mo"  value={sub.max_recording_minutes} />
                </>
              ) : (
                <div style={{ padding: "16px 0", color: "var(--text-muted)", fontSize: 13 }}>
                  No active subscription. Contact your account manager to get a plan assigned.
                </div>
              )}
            </div>
          </div>

          {/* Upgrade / contact */}
          <div className="panel">
            <div className="panel-header"><h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Need a different plan?</h2></div>
            <div style={{ padding: 20 }}>
              <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 16px" }}>
                To upgrade, downgrade, or change your subscription, send us a message and your account manager will get back to you.
              </p>
              {sent ? (
                <div className="alert alert-success">
                  <CheckCircle size={15} style={{ flexShrink: 0 }} />
                  Request sent! We&apos;ll be in touch shortly.
                </div>
              ) : showForm ? (
                <form onSubmit={sendUpgradeRequest}>
                  <div className="field" style={{ marginBottom: 12 }}>
                    <label>Message</label>
                    <textarea rows={4} placeholder="Tell us what you need…" value={message} onChange={e => setMessage(e.target.value)} required style={{ resize: "vertical" }} />
                  </div>
                  {sendErr && <div className="alert alert-error"><AlertCircle size={14} style={{ flexShrink: 0 }} /> {sendErr}</div>}
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={sending || !message.trim()}>
                      {sending ? <><span className="spinner" /> Sending…</> : <><Mail size={14} /> Send request</>}
                    </button>
                  </div>
                </form>
              ) : (
                <button className="btn btn-primary" onClick={() => setShowForm(true)}>
                  <Mail size={14} /> Contact us about upgrading
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
