// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { Activity, TrendingUp, Video, AlertCircle } from "lucide-react";

const BASE = process.env.NEXT_PUBLIC_CONTROL_API_URL || "http://localhost:8080";

type UsageMonth = { month: string; sessions_count: number; participant_minutes: number; recording_minutes: number };
type UsageResp = {
  current: { sessions_count: number; participant_minutes: number; recording_minutes: number };
  history: UsageMonth[];
  plan_limits: { max_sessions_per_month: number | null; max_participant_minutes: number | null; max_recording_minutes: number | null } | null;
};

async function portalGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed");
  return res.json() as Promise<T>;
}

function UsageBar({ value, max, color = "var(--accent)" }: { value: number; max: number | null; color?: string }) {
  if (!max) return null;
  const pct = Math.min(100, (value / max) * 100);
  const danger = pct > 90;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, height: 6, background: "var(--border)", borderRadius: 999 }}>
        <div style={{ height: "100%", width: `${pct}%`, background: danger ? "var(--red)" : color, borderRadius: 999, transition: "width 0.3s" }} />
      </div>
      <span style={{ fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap", minWidth: 60, textAlign: "right" }}>
        {pct.toFixed(0)}% of {max.toLocaleString()}
      </span>
    </div>
  );
}

export default function UsagePage() {
  const [data, setData]       = useState<UsageResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setData(await portalGet<UsageResp>("/portal/usage")); }
    catch { setError("Failed to load usage data."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const maxBar = data?.history.length
    ? Math.max(...data.history.map(h => h.sessions_count), 1)
    : 1;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10, margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
            <Activity size={20} style={{ color: "var(--accent)" }} /> Usage
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
            Current month usage across all your apps.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} /> {error}</div>}

      {loading ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 0", gap: 10, color: "var(--text-muted)" }}>
          <span className="spinner" /> Loading…
        </div>
      ) : data && (
        <>
          <div className="stats-grid">
            {[
              { label: "Sessions this month", value: data.current.sessions_count, icon: Activity, color: "var(--accent)", bg: "rgba(59,130,246,0.1)", limit: data.plan_limits?.max_sessions_per_month },
              { label: "Participant minutes", value: data.current.participant_minutes, icon: TrendingUp, color: "var(--green)", bg: "rgba(63,185,80,0.1)", limit: data.plan_limits?.max_participant_minutes },
              { label: "Recording minutes",  value: data.current.recording_minutes,  icon: Video,     color: "var(--yellow)", bg: "rgba(210,153,34,0.1)",   limit: data.plan_limits?.max_recording_minutes },
            ].map(s => (
              <div key={s.label} className="stat-card" style={{ gridColumn: "span 1" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                  <div className="stat-card-icon" style={{ background: s.bg }}>
                    <s.icon size={18} style={{ color: s.color }} />
                  </div>
                </div>
                <div className="stat-card-label">{s.label}</div>
                <div className="stat-card-value">{s.value.toLocaleString()}</div>
                {s.limit != null && (
                  <div style={{ marginTop: 10 }}>
                    <UsageBar value={s.value} max={s.limit} color={s.color} />
                  </div>
                )}
              </div>
            ))}
          </div>

          {data.history.length > 0 && (
            <div className="panel">
              <div className="panel-header">
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>6-month history</h2>
              </div>
              <div style={{ padding: "0 20px 20px" }}>
                {/* Bar chart */}
                <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 120, marginBottom: 8 }}>
                  {data.history.map(h => {
                    const pct = (h.sessions_count / maxBar) * 100;
                    const isCurrentMonth = h.month === data.history[data.history.length - 1]?.month;
                    return (
                      <div key={h.month} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                        <span style={{ fontSize: 10, color: "var(--text-muted)" }}>{h.sessions_count.toLocaleString()}</span>
                        <div style={{ width: "100%", height: `${Math.max(pct, 2)}%`, background: isCurrentMonth ? "var(--accent)" : "var(--border)", borderRadius: "4px 4px 0 0", transition: "height 0.3s", minHeight: 2 }} />
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  {data.history.map(h => (
                    <div key={h.month} style={{ flex: 1, textAlign: "center", fontSize: 10, color: "var(--text-muted)" }}>
                      {new Date(h.month + "-01").toLocaleDateString("en", { month: "short" })}
                    </div>
                  ))}
                </div>
              </div>

              <div className="table-wrap" style={{ borderTop: "1px solid var(--border)" }}>
                <table>
                  <thead><tr><th>Month</th><th>Sessions</th><th>Participant min.</th><th>Recording min.</th></tr></thead>
                  <tbody>
                    {[...data.history].reverse().map(h => (
                      <tr key={h.month}>
                        <td style={{ fontWeight: 500 }}>
                          {new Date(h.month + "-01").toLocaleDateString("en", { month: "long", year: "numeric" })}
                        </td>
                        <td>{h.sessions_count.toLocaleString()}</td>
                        <td>{h.participant_minutes.toLocaleString()}</td>
                        <td>{h.recording_minutes.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
