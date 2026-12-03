// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Activity, Clock, Eye, Mic, AlertCircle, Users, ExternalLink, Gauge } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from "recharts";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import Link from "next/link";

type UsageSummary = {
  total_participant_sessions: number;
  publisher_minutes: number;
  viewer_minutes: number;
  total_minutes: number;
  peak_concurrent: number | null;
  by_app: { app_id: string; app_name: string; publisher_minutes: number; viewer_minutes: number }[];
};

type UsageBucket = { bucket: string; publisher_minutes: number; viewer_minutes: number; total_sessions: number };

type AppUsage = {
  period_days: number;
  granularity: string;
  summary: Omit<UsageSummary, "by_app">;
  buckets: UsageBucket[];
};

function fmtMinutes(m: number) {
  if (m < 60) return `${m} min`;
  const h = (m / 60).toFixed(1);
  return `${h} hr`;
}

export default function UsagePage() {
  const router = useRouter();
  const [data, setData] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState(30);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true); setError(null);
    try {
      const d = await apiGet<UsageSummary>(`/admin/usage?days=${days}`, token);
      setData(d); setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load usage data.");
    } finally { setLoading(false); }
  }, [days, router]);

  useEffect(() => { void load(); }, [load]);

  const byAppData = (data?.by_app ?? []).map(a => ({
    name: a.app_name.length > 16 ? a.app_name.slice(0, 14) + "…" : a.app_name,
    "Publisher min": a.publisher_minutes,
    "Viewer min": a.viewer_minutes,
  }));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}><Activity size={18} /> Usage Metering</h1>
          <div className="subtitle">Publisher and viewer minutes across all apps</div>
        </div>
        <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={load} />
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} />{error}</div>}

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, color: "var(--text-muted)", alignSelf: "center" }}>Period:</span>
        {[7, 14, 30, 60, 90].map(d => (
          <button key={d} className={`btn btn-sm ${days === d ? "btn-primary" : "btn-ghost"}`} onClick={() => setDays(d)}>{d}d</button>
        ))}
      </div>

      {/* Stat cards */}
      {data && (
        <div className="stats-grid" style={{ marginBottom: 24 }}>
          {[
            { label: "Participant sessions", value: data.total_participant_sessions.toLocaleString(), icon: <Activity size={16} />, color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
            { label: "Total minutes",        value: fmtMinutes(data.total_minutes),                   icon: <Clock size={16} />,    color: "#a78bfa", bg: "rgba(167,139,250,0.1)" },
            { label: "Publisher min",        value: fmtMinutes(data.publisher_minutes),               icon: <Mic size={16} />,      color: "#3fb950", bg: "rgba(63,185,80,0.1)" },
            { label: "Viewer min",           value: fmtMinutes(data.viewer_minutes),                  icon: <Eye size={16} />,      color: "#d29922", bg: "rgba(210,153,34,0.1)" },
            ...(data.peak_concurrent != null ? [{
              label: "Peak concurrent", value: String(data.peak_concurrent), icon: <Users size={16} />, color: "#ef4444", bg: "rgba(239,68,68,0.1)",
            }] : []),
          ].map(s => (
            <div className="stat-card" key={s.label}>
              <div className="stat-card-icon" style={{ background: s.bg, color: s.color }}>{s.icon}</div>
              <div className="stat-card-label">{s.label}</div>
              <div className="stat-card-value" style={{ color: s.color, fontSize: 22 }}>{s.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* By-app chart */}
      {byAppData.length > 0 && (
        <div className="panel" style={{ marginBottom: 24 }}>
          <div className="panel-header"><h2>Minutes by app — last {days}d</h2></div>
          <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={byAppData} margin={{ top: 0, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Publisher min" fill="#3fb950" radius={[3, 3, 0, 0]} stackId="a" />
                <Bar dataKey="Viewer min"    fill="#3b82f6" radius={[3, 3, 0, 0]} stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* By-app table */}
      {(data?.by_app.length ?? 0) > 0 && (
        <div className="panel">
          <div className="panel-header"><h2>App breakdown</h2></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>App</th><th>Publisher min</th><th>Viewer min</th><th>Total min</th><th></th></tr>
              </thead>
              <tbody>
                {data!.by_app.map((a, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: 500 }}>{a.app_name}</td>
                    <td>{fmtMinutes(a.publisher_minutes)}</td>
                    <td>{fmtMinutes(a.viewer_minutes)}</td>
                    <td style={{ color: "var(--text-muted)" }}>{fmtMinutes(a.publisher_minutes + a.viewer_minutes)}</td>
                    <td>
                      <div style={{ display: "flex", gap: 6 }}>
                        <Link href={`/apps/${a.app_id}`} className="btn btn-xs btn-ghost" title="App details" style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <ExternalLink size={11} /> Details
                        </Link>
                        <Link href={`/apps/${a.app_id}?tab=rate-limits`} className="btn btn-xs btn-ghost" title="Rate limits" style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <Gauge size={11} /> Limits
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && (data?.by_app.length ?? 0) === 0 && (
        <div className="empty-state"><Activity size={28} /><p>No usage data yet. It populates as participants join sessions.</p></div>
      )}
    </div>
  );
}
