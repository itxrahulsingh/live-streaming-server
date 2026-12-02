// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Video, AppWindow, Webhook, TrendingUp, Activity } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, AreaChart, Area, CartesianGrid,
} from "recharts";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import { useLive } from "@/lib/use-live";

type Stats = {
  active_sessions: number; sessions_today: number;
  active_apps: number; pending_webhooks: number;
  sessions_by_type: { room_type: string; n: number }[];
  sessions_by_status: { status: string; n: number }[];
};
type Room = {
  id: string; app_name: string; room_type: string;
  livekit_room_name: string; status: string; created_at: string;
};
type PagedResponse<T> = { items: T[]; total: number };
type TrendBucket = { bucket: string; total: number; ended: number; active: number };
type TrendData = { buckets: TrendBucket[] };

const ROOM_TYPE_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group", voice_room: "Voice",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};

const STATUS_COLORS: Record<string, string> = {
  active:  "#3fb950",
  pending: "#d29922",
  ended:   "#848d97",
  error:   "#f85149",
};

const TYPE_COLORS = ["#3b82f6", "#a78bfa", "#3fb950", "#f59e0b", "#ef4444"];

function statusBadge(s: string) {
  const cls = s === "active" ? "badge-green" : s === "pending" ? "badge-yellow" : s === "error" ? "badge-red" : "badge-gray";
  return <span className={`badge ${cls}`}>{s}</span>;
}

function ChartTooltipStyle({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 12px", fontSize: 13 }}>
      <div style={{ color: "var(--text-muted)", marginBottom: 2 }}>{label}</div>
      <div style={{ fontWeight: 700, color: "var(--text)" }}>{payload[0].value}</div>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();

  const fetcher = useCallback(async () => {
    const token = getToken();
    if (!token) throw new ApiError(401, "UNAUTHORIZED", "");
    const [stats, rooms, trend] = await Promise.all([
      apiGet<Stats>("/admin/stats", token),
      apiGet<PagedResponse<Room>>("/admin/rooms?limit=8&status=active", token),
      apiGet<TrendData>("/admin/analytics/sessions?days=7&granularity=day", token),
    ]);
    return { stats, rooms: rooms.items, trend: trend.buckets };
  }, []);

  const { data, error, loading, lastAt, refresh } = useLive(fetcher, 15_000);

  useEffect(() => {
    if (error?.includes("401")) router.push("/login");
  }, [error, router]);

  const stats = data?.stats;
  const rooms = data?.rooms ?? [];
  const trendData = (data?.trend ?? []).map(b => ({
    name: new Date(b.bucket).toLocaleDateString([], { month: "short", day: "numeric" }),
    Sessions: b.total,
  }));

  const byTypeData = (stats?.sessions_by_type ?? []).map(r => ({
    name: ROOM_TYPE_LABEL[r.room_type] ?? r.room_type,
    value: r.n,
  }));

  const byStatusData = (stats?.sessions_by_status ?? []).map(r => ({
    name: r.status,
    value: r.n,
    fill: STATUS_COLORS[r.status] ?? "#848d97",
  }));

  const statCards = [
    { label: "Active sessions",  value: stats?.active_sessions,  icon: <Video size={16} />,      color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
    { label: "Sessions today",   value: stats?.sessions_today,   icon: <TrendingUp size={16} />,  color: "#a78bfa", bg: "rgba(167,139,250,0.1)" },
    { label: "Active apps",      value: stats?.active_apps,      icon: <AppWindow size={16} />,   color: "#3fb950", bg: "rgba(63,185,80,0.1)" },
    { label: "Pending webhooks", value: stats?.pending_webhooks, icon: <Webhook size={16} />,     color: "#d29922", bg: "rgba(210,153,34,0.1)" },
  ];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <div className="subtitle">Platform overview — auto-refreshes every 15s</div>
        </div>
        <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={refresh} />
      </div>

      {error && !error.includes("401") && <div className="alert alert-error">{error}</div>}

      {/* Stat cards */}
      <div className="stats-grid">
        {statCards.map(s => (
          <div className="stat-card" key={s.label}>
            <div className="stat-card-icon" style={{ background: s.bg, color: s.color }}>{s.icon}</div>
            <div className="stat-card-label">{s.label}</div>
            <div className="stat-card-value" style={{ color: s.color }}>
              {s.value ?? <span style={{ fontSize: 20, color: "var(--text-dim)" }}>—</span>}
            </div>
          </div>
        ))}
      </div>

      {/* 7-day trend */}
      {trendData.length > 0 && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-header">
            <h2>Sessions — last 7 days</h2>
          </div>
          <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
            <ResponsiveContainer width="100%" height={160}>
              <AreaChart data={trendData} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gSessions" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="#3b82f6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12.5 }} />
                <Area type="monotone" dataKey="Sessions" stroke="#3b82f6" strokeWidth={2} fill="url(#gSessions)" dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Charts row */}
      {stats && (
        <div className="charts-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
          {/* Bar chart — sessions by type */}
          <div className="panel">
            <div className="panel-header"><h2>Sessions by type</h2></div>
            <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
              {byTypeData.length === 0 ? (
                <div className="empty-state" style={{ padding: 24 }}><p>No session data yet</p></div>
              ) : (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={byTypeData} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip content={<ChartTooltipStyle />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                      {byTypeData.map((_, i) => (
                        <Cell key={i} fill={TYPE_COLORS[i % TYPE_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Pie chart — sessions by status */}
          <div className="panel">
            <div className="panel-header"><h2>Sessions by status</h2></div>
            <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
              {byStatusData.length === 0 ? (
                <div className="empty-state" style={{ padding: 24 }}><p>No session data yet</p></div>
              ) : (
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie
                      data={byStatusData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%" cy="50%"
                      innerRadius={45} outerRadius={70}
                      paddingAngle={3}
                    >
                      {byStatusData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltipStyle />} />
                    <Legend
                      iconType="circle" iconSize={8}
                      formatter={(v) => <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{v}</span>}
                    />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Live sessions table */}
      <div className="panel">
        <div className="panel-header">
          <h2>Live sessions</h2>
          <span className="badge badge-green">{stats?.active_sessions ?? 0} active</span>
        </div>
        {loading && !data ? (
          <div className="empty-state"><span className="spinner" /></div>
        ) : rooms.length === 0 ? (
          <div className="empty-state">
            <Activity size={28} />
            <p>No active sessions right now.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>App</th><th>Type</th><th>Room name</th><th>Status</th><th>Created</th></tr>
              </thead>
              <tbody>
                {rooms.map(r => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 500 }}>{r.app_name}</td>
                    <td><span className="badge badge-blue">{ROOM_TYPE_LABEL[r.room_type] ?? r.room_type}</span></td>
                    <td className="mono">{r.livekit_room_name}</td>
                    <td>{statusBadge(r.status)}</td>
                    <td style={{ color: "var(--text-muted)" }}>{new Date(r.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
