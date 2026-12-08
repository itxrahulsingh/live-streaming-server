// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState } from "react";
import { Activity, AppWindow, CreditCard, TrendingUp, AlertCircle } from "lucide-react";
import { getClientToken } from "@/lib/client-auth";
import { apiGet } from "@/lib/api";

const BASE = process.env.NEXT_PUBLIC_CONTROL_API_URL || "http://localhost:8080";

type Me = {
  name: string; email: string; company: string | null;
  plan_display_name: string | null; plan_name: string | null;
  max_sessions_per_month: number | null; subscription_status: string | null;
  current_period_end: string | null;
};
type UsageSummary = {
  current: { sessions_count: number; participant_minutes: number; recording_minutes: number };
  plan_limits: { max_sessions_per_month: number | null } | null;
};
type AppsResp = { items: { id: string; name: string; credential_prefix: string; status: string; sessions_this_month: number }[]; plan: null };

async function portalGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed");
  return res.json() as Promise<T>;
}

export default function PortalDashboard() {
  const [me, setMe]           = useState<Me | null>(null);
  const [usage, setUsage]     = useState<UsageSummary | null>(null);
  const [apps, setApps]       = useState<AppsResp | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      portalGet<Me>("/portal/auth/me"),
      portalGet<UsageSummary>("/portal/usage"),
      portalGet<AppsResp>("/portal/apps"),
    ]).then(([m, u, a]) => { setMe(m); setUsage(u); setApps(a); }).finally(() => setLoading(false));
  }, []);

  const sessionPct = usage && usage.plan_limits?.max_sessions_per_month
    ? Math.min(100, (usage.current.sessions_count / usage.plan_limits.max_sessions_per_month) * 100)
    : null;

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "80px 0", gap: 10, color: "var(--text-muted)" }}>
      <span className="spinner" /> Loading…
    </div>
  );

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
            Welcome back{me ? `, ${me.name.split(" ")[0]}` : ""}
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
            {me?.company ?? me?.email} · {me?.plan_display_name ?? "No plan"} plan
          </p>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <div className="stat-card-icon" style={{ background: "rgba(59,130,246,0.1)" }}>
              <Activity size={18} style={{ color: "var(--accent)" }} />
            </div>
          </div>
          <div className="stat-card-label">Sessions this month</div>
          <div className="stat-card-value">{usage?.current.sessions_count.toLocaleString() ?? "—"}</div>
          {usage?.plan_limits?.max_sessions_per_month != null && (
            <div className="stat-card-change">
              of {usage.plan_limits.max_sessions_per_month.toLocaleString()} limit
            </div>
          )}
          {sessionPct !== null && (
            <div style={{ marginTop: 8, height: 4, background: "var(--border)", borderRadius: 999 }}>
              <div style={{ height: "100%", width: `${sessionPct}%`, background: sessionPct > 90 ? "var(--red)" : "var(--accent)", borderRadius: 999, transition: "width 0.3s" }} />
            </div>
          )}
        </div>

        <div className="stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <div className="stat-card-icon" style={{ background: "rgba(63,185,80,0.1)" }}>
              <TrendingUp size={18} style={{ color: "var(--green)" }} />
            </div>
          </div>
          <div className="stat-card-label">Participant minutes</div>
          <div className="stat-card-value">{usage?.current.participant_minutes.toLocaleString() ?? "—"}</div>
          <div className="stat-card-change">this month</div>
        </div>

        <div className="stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <div className="stat-card-icon" style={{ background: "rgba(59,130,246,0.1)" }}>
              <AppWindow size={18} style={{ color: "var(--accent)" }} />
            </div>
          </div>
          <div className="stat-card-label">Active apps</div>
          <div className="stat-card-value">{apps?.items.length ?? "—"}</div>
          <div className="stat-card-change">integrations</div>
        </div>

        <div className="stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <div className="stat-card-icon" style={{ background: "rgba(210,153,34,0.1)" }}>
              <CreditCard size={18} style={{ color: "var(--yellow)" }} />
            </div>
          </div>
          <div className="stat-card-label">Plan</div>
          <div className="stat-card-value" style={{ fontSize: 20 }}>{me?.plan_display_name ?? "Free"}</div>
          {me?.subscription_status && <div className="stat-card-change">{me.subscription_status}</div>}
        </div>
      </div>

      {apps && apps.items.length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Your apps</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>App name</th><th>API key prefix</th><th>Sessions this month</th><th>Status</th></tr></thead>
              <tbody>
                {apps.items.map((a: { id: string; name: string; credential_prefix: string; status: string; sessions_this_month: number }) => (
                  <tr key={a.id}>
                    <td style={{ fontWeight: 500 }}>{a.name}</td>
                    <td className="mono">{a.credential_prefix}…</td>
                    <td>{a.sessions_this_month.toLocaleString()}</td>
                    <td><span className={`badge ${a.status === "active" ? "badge-green" : "badge-gray"}`}>{a.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
