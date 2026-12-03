// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, Legend, Cell,
} from "recharts";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useLive } from "@/lib/use-live";
import LiveIndicator from "@/components/LiveIndicator";
import Link from "next/link";

type AnalyticsData = {
  period_days: number;
  granularity: string;
  summary: {
    total: number; ended: number; active: number;
    peak_concurrent: number; avg_duration_seconds: number | null;
  };
  by_type: { room_type: string; n: number }[];
  buckets: { bucket: string; total: number; ended: number; active: number }[];
};

type AppsData = {
  period_days: number;
  apps: { app_id: string; app_name: string; total: number; active: number; ended: number }[];
};

const ROOM_TYPE_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group call", voice_room: "Voice room",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};

const TYPE_COLORS = ["#3b82f6", "#a78bfa", "#3fb950", "#f59e0b", "#ef4444"];

function fmtDuration(s: number | null) {
  if (!s) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

function fmtBucket(bucket: string, granularity: string) {
  const d = new Date(bucket);
  if (granularity === "hour") return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 8, padding: "10px 14px", fontSize: 12.5 }}>
      <div style={{ color: "var(--text-muted)", marginBottom: 6 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ display: "flex", justifyContent: "space-between", gap: 16, color: p.color }}>
          <span>{p.name}</span><strong>{p.value}</strong>
        </div>
      ))}
    </div>
  );
}

export default function AnalyticsPage() {
  const router = useRouter();
  const [days, setDays] = useState(7);
  const [granularity, setGranularity] = useState<"day" | "hour">("day");

  const fetcher = useCallback(async () => {
    const token = getToken();
    if (!token) throw new ApiError(401, "UNAUTHORIZED", "");
    const [sessions, apps] = await Promise.all([
      apiGet<AnalyticsData>(`/admin/analytics/sessions?days=${days}&granularity=${granularity}`, token),
      apiGet<AppsData>(`/admin/analytics/apps?days=${days}`, token),
    ]);
    return { sessions, apps };
  }, [days, granularity]);

  const { data, error, loading, lastAt, refresh } = useLive(fetcher, 60_000);

  if (error?.includes("401")) { router.push("/login"); return null; }

  const sessions = data?.sessions;
  const apps = data?.apps;

  const chartData = (sessions?.buckets ?? []).map(b => ({
    name: fmtBucket(b.bucket, granularity),
    Total: b.total,
    Ended: b.ended,
    Active: b.active,
  }));

  const summaryCards = [
    { label: "Total sessions",    value: sessions?.summary.total,            color: "#3b82f6" },
    { label: "Ended",             value: sessions?.summary.ended,            color: "#848d97" },
    { label: "Active",            value: sessions?.summary.active,           color: "#3fb950" },
    { label: "Peak concurrent",   value: sessions?.summary.peak_concurrent,  color: "#a78bfa" },
    { label: "Avg duration",      value: fmtDuration(sessions?.summary.avg_duration_seconds ?? null), color: "#d29922", isText: true },
  ];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Analytics</h1>
          <div className="subtitle">Session trends and usage breakdown</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={refresh} />
          <select value={days} onChange={e => setDays(Number(e.target.value))} className="form-input" style={{ width: "auto" }}>
            {[1, 7, 14, 30, 90].map(d => <option key={d} value={d}>Last {d} day{d !== 1 ? "s" : ""}</option>)}
          </select>
          <select value={granularity} onChange={e => setGranularity(e.target.value as "day" | "hour")} className="form-input" style={{ width: "auto" }}>
            <option value="day">By day</option>
            <option value="hour">By hour</option>
          </select>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {/* Summary cards */}
      <div className="stats-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))" }}>
        {summaryCards.map(c => (
          <div className="stat-card" key={c.label}>
            <div className="stat-card-label">{c.label}</div>
            <div className="stat-card-value" style={{ color: c.color, fontSize: c.isText ? 22 : 30 }}>
              {loading ? <span style={{ fontSize: 20, color: "var(--text-dim)" }}>—</span> : c.value}
            </div>
          </div>
        ))}
      </div>

      {/* Trend chart */}
      <div className="panel">
        <div className="panel-header">
          <h2>Session volume — last {days} day{days !== 1 ? "s" : ""}</h2>
        </div>
        <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
          {loading ? (
            <div className="empty-state" style={{ padding: 32 }}><span className="spinner" /></div>
          ) : chartData.length === 0 ? (
            <div className="empty-state" style={{ padding: 32 }}><p>No session data for this period.</p></div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={chartData} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="#3b82f6" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gEnded" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="#848d97" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#848d97" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<ChartTip />} />
                <Legend iconType="circle" iconSize={8} formatter={v => <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{v}</span>} />
                <Area type="monotone" dataKey="Total" stroke="#3b82f6" strokeWidth={2} fill="url(#gTotal)" dot={false} />
                <Area type="monotone" dataKey="Ended" stroke="#848d97" strokeWidth={1.5} fill="url(#gEnded)" dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Bottom row: by type + by app */}
      <div className="charts-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        {/* Sessions by type */}
        <div className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-header"><h2>By session type</h2></div>
          <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
            {!sessions || sessions.by_type.length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}><p>No data.</p></div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={sessions.by_type.map(r => ({ name: ROOM_TYPE_LABEL[r.room_type] ?? r.room_type, Sessions: r.n }))} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
                  <Bar dataKey="Sessions" radius={[4, 4, 0, 0]}>
                    {sessions.by_type.map((_, i) => <Cell key={i} fill={TYPE_COLORS[i % TYPE_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Top apps */}
        <div className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-header"><h2>Top apps</h2></div>
          <div className="panel-body" style={{ padding: "12px 20px" }}>
            {!apps || apps.apps.length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}><p>No data.</p></div>
            ) : (
              apps.apps.map((a, i) => {
                const pct = apps.apps[0]?.total ? Math.round((a.total / apps.apps[0].total) * 100) : 0;
                return (
                  <div key={a.app_id} style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, marginBottom: 4 }}>
                      <Link href={`/apps/${a.app_id}`} style={{ fontWeight: 500, color: "var(--text)", textDecoration: "none" }} className="hover-accent">
                        {a.app_name}
                      </Link>
                      <span style={{ color: "var(--text-muted)" }}>{a.total} sessions</span>
                    </div>
                    <div style={{ height: 6, background: "var(--bg)", borderRadius: 999, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${pct}%`, background: TYPE_COLORS[i % TYPE_COLORS.length], borderRadius: 999, transition: "width 0.4s" }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
