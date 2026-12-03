// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Video, TrendingUp, Clock, AlertCircle,
  ChevronLeft, ChevronRight, Users, ExternalLink, Settings,
  Mic, Eye, Activity, Webhook, Gauge, Save, RotateCcw, Info,
} from "lucide-react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, Cell, Legend,
} from "recharts";
import { apiGet, apiPut, apiDelete, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";
import Link from "next/link";

type AppDetail = {
  id: string; name: string; credential_prefix: string;
  status: string; created_at: string; updated_at: string;
  stats: {
    total_sessions: number; active_sessions: number;
    ended_sessions: number; sessions_today: number;
    last_session_at: string | null;
  };
};
type Session = {
  id: string; external_room_id: string; room_type: string;
  rtc_room_name: string; status: string; host_user_id: string | null;
  max_participants: number | null; started_at: string | null;
  ended_at: string | null; created_at: string;
};
type Analytics = {
  period_days: number; granularity: string;
  summary: { total: number; ended: number; active: number; avg_duration_seconds: number | null };
  by_type: { room_type: string; n: number }[];
  buckets: { bucket: string; total: number; ended: number; active: number }[];
  top_rooms: { external_room_id: string; room_type: string; status: string; created_at: string; duration_seconds: number | null }[];
};
type UsageSummary = {
  total_participant_sessions: number;
  publisher_minutes: number;
  viewer_minutes: number;
  total_minutes: number;
};
type UsageBucket = { bucket: string; publisher_minutes: number; viewer_minutes: number; total_sessions: number };
type UsageData = { period_days: number; granularity: string; summary: UsageSummary; buckets: UsageBucket[] };
type Participant = {
  id: string; session_id: string; identity: string; role: string;
  is_publisher: boolean; joined_at: string; left_at: string | null;
  duration_secs: number | null; external_room_id: string; room_type: string;
};
type RateLimitEntry = { max: number; windowSecs: number };
type RateLimitCurrent = { count: number; max: number; resetAt: number };
type RateLimits = {
  redis_available: boolean;
  platform_defaults: { sessions: RateLimitEntry; tokens: RateLimitEntry };
  overrides: { sessions: RateLimitEntry | null; tokens: RateLimitEntry | null };
  effective: { sessions: RateLimitEntry; tokens: RateLimitEntry };
  current: { sessions: RateLimitCurrent; tokens: RateLimitCurrent };
};

const ROOM_TYPE_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group", voice_room: "Voice",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};
const TYPE_COLORS = ["#3b82f6", "#a78bfa", "#3fb950", "#f59e0b", "#ef4444"];
const PAGE_SIZE = 20;

function statusBadge(s: string) {
  const cls = s === "active" ? "badge-green" : s === "pending" ? "badge-yellow" : s === "error" ? "badge-red" : "badge-gray";
  return <span className={`badge ${cls}`}>{s}</span>;
}
function fmtDuration(secs: number | null) {
  if (!secs) return "—";
  const m = Math.floor(secs / 60);
  const s = Math.round(secs % 60);
  if (m < 60) return `${m}m ${s}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
function fmtMinutes(m: number) {
  if (m < 60) return `${m} min`;
  return `${(m / 60).toFixed(1)} hr`;
}

export default function AppDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [tab, setTab] = useState<"sessions" | "usage" | "rate-limits">("sessions");

  // ── App + sessions state ──────────────────────────────────────────────────
  const [app, setApp] = useState<AppDetail | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [sessions, setSessions] = useState<{ items: Session[]; total: number } | null>(null);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [period, setPeriod] = useState(7);
  const [granularity, setGranularity] = useState("day");
  const [loading, setLoading] = useState(true);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [lastAt, setLastAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);

  // ── Usage state ───────────────────────────────────────────────────────────
  const [usageData, setUsageData] = useState<UsageData | null>(null);
  const [participants, setParticipants] = useState<{ items: Participant[]; total: number } | null>(null);
  const [usagePeriod, setUsagePeriod] = useState(30);
  const [usageGranularity, setUsageGranularity] = useState("day");
  const [usageLoading, setUsageLoading] = useState(false);
  const [partPage, setPartPage] = useState(0);
  const [partLoading, setPartLoading] = useState(false);

  // ── Rate limits state ─────────────────────────────────────────────────────
  const [rl, setRl] = useState<RateLimits | null>(null);
  const [rlLoading, setRlLoading] = useState(false);
  const [rlSaving, setRlSaving] = useState(false);
  const [rlMsg, setRlMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [rlForm, setRlForm] = useState({
    sessions_max: "", sessions_window: "", tokens_max: "", tokens_window: "",
  });

  const loadApp = useCallback(async () => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true); setError(null);
    try {
      const [appData, analyticsData] = await Promise.all([
        apiGet<AppDetail>(`/admin/apps/${id}`, token),
        apiGet<Analytics>(`/admin/apps/${id}/analytics?days=${period}&granularity=${granularity}`, token),
      ]);
      setApp(appData); setAnalytics(analyticsData); setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else if (err instanceof ApiError && err.status === 404) router.push("/apps");
      else setError("Failed to load app details.");
    } finally { setLoading(false); }
  }, [id, period, granularity, router]);

  const loadSessions = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setSessionsLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
      if (statusFilter) qs.set("status", statusFilter);
      if (typeFilter)   qs.set("room_type", typeFilter);
      const data = await apiGet<{ items: Session[]; total: number }>(`/admin/apps/${id}/sessions?${qs}`, token);
      setSessions(data);
    } catch { /* non-fatal */ }
    finally { setSessionsLoading(false); }
  }, [id, page, statusFilter, typeFilter]);

  const loadUsage = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setUsageLoading(true);
    try {
      const data = await apiGet<UsageData>(`/admin/apps/${id}/usage?days=${usagePeriod}&granularity=${usageGranularity}`, token);
      setUsageData(data);
    } catch { /* non-fatal */ }
    finally { setUsageLoading(false); }
  }, [id, usagePeriod, usageGranularity]);

  const loadParticipants = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setPartLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(partPage * PAGE_SIZE) });
      const data = await apiGet<{ items: Participant[]; total: number }>(`/admin/apps/${id}/usage/participants?${qs}`, token);
      setParticipants(data);
    } catch { /* non-fatal */ }
    finally { setPartLoading(false); }
  }, [id, partPage]);

  const loadRateLimits = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setRlLoading(true);
    try {
      const data = await apiGet<RateLimits>(`/admin/apps/${id}/rate-limits`, token);
      setRl(data);
      setRlForm({
        sessions_max:    data.overrides.sessions?.max      != null ? String(data.overrides.sessions.max)      : "",
        sessions_window: data.overrides.sessions?.windowSecs != null ? String(data.overrides.sessions.windowSecs) : "",
        tokens_max:      data.overrides.tokens?.max        != null ? String(data.overrides.tokens.max)        : "",
        tokens_window:   data.overrides.tokens?.windowSecs   != null ? String(data.overrides.tokens.windowSecs)   : "",
      });
    } catch { /* non-fatal */ }
    finally { setRlLoading(false); }
  }, [id]);

  useEffect(() => { void loadApp(); }, [loadApp]);
  useEffect(() => { void loadSessions(); }, [loadSessions]);
  useEffect(() => { if (tab === "usage") { void loadUsage(); void loadParticipants(); } }, [tab, loadUsage, loadParticipants]);
  useEffect(() => { if (tab === "rate-limits") { void loadRateLimits(); } }, [tab, loadRateLimits]);

  const trendData = (analytics?.buckets ?? []).map(b => ({
    name: granularity === "hour"
      ? new Date(b.bucket).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : new Date(b.bucket).toLocaleDateString([], { month: "short", day: "numeric" }),
    Sessions: b.total, Active: b.active,
  }));
  const byTypeData = (analytics?.by_type ?? []).map(r => ({ name: ROOM_TYPE_LABEL[r.room_type] ?? r.room_type, value: r.n }));
  const usageChartData = (usageData?.buckets ?? []).map(b => ({
    name: usageGranularity === "hour"
      ? new Date(b.bucket).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : new Date(b.bucket).toLocaleDateString([], { month: "short", day: "numeric" }),
    "Publisher min": b.publisher_minutes,
    "Viewer min": b.viewer_minutes,
  }));

  const pages = Math.ceil((sessions?.total ?? 0) / PAGE_SIZE);
  const partPages = Math.ceil((participants?.total ?? 0) / PAGE_SIZE);

  if (loading && !app) {
    return <div className="page"><div className="empty-state"><span className="spinner" /></div></div>;
  }

  return (
    <div className="page">
      {/* Header */}
      <div className="page-header">
        <div>
          <button className="btn btn-ghost btn-sm" onClick={() => router.back()} style={{ marginBottom: 8 }}>
            <ArrowLeft size={14} /> Apps
          </button>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {app?.name}{app && statusBadge(app.status)}
          </h1>
          <div className="subtitle">
            ID: <code style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{id}</code>
            {" · "}Credential prefix: <code style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{app?.credential_prefix}…</code>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Link href={`/apps/${id}/webhooks`} className="btn btn-ghost btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Webhook size={13} /> Webhooks
          </Link>
          <Link href={`/apps/${id}/edit`} className="btn btn-ghost btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Settings size={13} /> Edit app
          </Link>
          <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={loadApp} />
        </div>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      {/* Stat cards */}
      {app && (
        <div className="stats-grid" style={{ marginBottom: 20 }}>
          {[
            { label: "Total sessions",  value: app.stats.total_sessions,  icon: <Video size={16} />,      color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
            { label: "Active now",      value: app.stats.active_sessions,  icon: <TrendingUp size={16} />, color: "#3fb950", bg: "rgba(63,185,80,0.1)" },
            { label: "Sessions today",  value: app.stats.sessions_today,   icon: <TrendingUp size={16} />, color: "#a78bfa", bg: "rgba(167,139,250,0.1)" },
            { label: "Avg duration",    value: fmtDuration(analytics?.summary.avg_duration_seconds ?? null), icon: <Clock size={16} />, color: "#d29922", bg: "rgba(210,153,34,0.1)" },
          ].map(s => (
            <div className="stat-card" key={s.label}>
              <div className="stat-card-icon" style={{ background: s.bg, color: s.color }}>{s.icon}</div>
              <div className="stat-card-label">{s.label}</div>
              <div className="stat-card-value" style={{ color: s.color, fontSize: typeof s.value === "string" ? 20 : 28 }}>
                {s.value ?? <span style={{ fontSize: 20, color: "var(--text-dim)" }}>—</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab switcher */}
      <div style={{ display: "flex", gap: 4, marginBottom: 20, borderBottom: "1px solid var(--border)", paddingBottom: 0 }}>
        {([
          { key: "sessions",    label: "Sessions",        icon: <Video size={14} /> },
          { key: "usage",       label: "Usage & Minutes",  icon: <Activity size={14} /> },
          { key: "rate-limits", label: "Rate limits",      icon: <Gauge size={14} /> },
        ] as const).map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "8px 16px", fontSize: 13, fontWeight: tab === t.key ? 600 : 400,
              background: "none", border: "none", cursor: "pointer",
              color: tab === t.key ? "var(--accent)" : "var(--text-muted)",
              borderBottom: tab === t.key ? "2px solid var(--accent)" : "2px solid transparent",
              marginBottom: -1,
            }}
          >
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {/* ── Sessions tab ─────────────────────────────────────────────────────── */}
      {tab === "sessions" && (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>Period:</span>
            {[1, 7, 14, 30, 90].map(d => (
              <button key={d} className={`btn btn-sm ${period === d ? "btn-primary" : "btn-ghost"}`} onClick={() => setPeriod(d)}>{d}d</button>
            ))}
            <span style={{ marginLeft: 8, fontSize: 13, color: "var(--text-muted)" }}>Granularity:</span>
            {["day", "hour"].map(g => (
              <button key={g} className={`btn btn-sm ${granularity === g ? "btn-primary" : "btn-ghost"}`} onClick={() => setGranularity(g)}>{g}</button>
            ))}
          </div>

          {analytics && trendData.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 16, marginBottom: 20 }}>
              <div className="panel">
                <div className="panel-header"><h2>Session volume — {period}d</h2></div>
                <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
                  <ResponsiveContainer width="100%" height={160}>
                    <AreaChart data={trendData} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gApp" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%"  stopColor="#3b82f6" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} allowDecimals={false} />
                      <Tooltip contentStyle={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12.5 }} />
                      <Area type="monotone" dataKey="Sessions" stroke="#3b82f6" strokeWidth={2} fill="url(#gApp)" dot={false} />
                      <Area type="monotone" dataKey="Active" stroke="#3fb950" strokeWidth={1.5} fill="none" dot={false} strokeDasharray="4 2" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="panel">
                <div className="panel-header"><h2>By type</h2></div>
                <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
                  {byTypeData.length === 0 ? (
                    <div className="empty-state" style={{ padding: 24 }}><p>No data</p></div>
                  ) : (
                    <ResponsiveContainer width="100%" height={160}>
                      <BarChart data={byTypeData} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} allowDecimals={false} />
                        <Tooltip contentStyle={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                        <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                          {byTypeData.map((_, i) => <Cell key={i} fill={TYPE_COLORS[i % TYPE_COLORS.length]} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>
          )}

          {(analytics?.top_rooms ?? []).length > 0 && (
            <div className="panel" style={{ marginBottom: 20 }}>
              <div className="panel-header"><h2>Recent rooms</h2></div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Room ID</th><th>Type</th><th>Status</th><th>Duration</th><th>Created</th><th></th></tr></thead>
                  <tbody>
                    {analytics!.top_rooms.map((r, i) => (
                      <tr key={i}>
                        <td className="mono" style={{ fontSize: 12 }}>{r.external_room_id}</td>
                        <td><span className="badge badge-blue">{ROOM_TYPE_LABEL[r.room_type] ?? r.room_type}</span></td>
                        <td>{statusBadge(r.status)}</td>
                        <td style={{ color: "var(--text-muted)" }}>{fmtDuration(r.duration_seconds)}</td>
                        <td style={{ color: "var(--text-muted)" }}>{new Date(r.created_at).toLocaleString()}</td>
                        <td></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="panel">
            <div className="panel-header">
              <h2>All sessions</h2>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(0); }} className="form-input" style={{ width: "auto", fontSize: 12, padding: "4px 8px", height: 30 }}>
                  <option value="">All statuses</option>
                  <option value="active">Active</option>
                  <option value="pending">Pending</option>
                  <option value="ended">Ended</option>
                  <option value="error">Error</option>
                </select>
                <select value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setPage(0); }} className="form-input" style={{ width: "auto", fontSize: 12, padding: "4px 8px", height: 30 }}>
                  <option value="">All types</option>
                  <option value="one_to_one">1-to-1</option>
                  <option value="group_call">Group call</option>
                  <option value="voice_room">Voice room</option>
                  <option value="pk_battle">PK battle</option>
                  <option value="broadcast">Broadcast</option>
                </select>
              </div>
            </div>
            {sessionsLoading && !sessions ? (
              <div className="empty-state"><span className="spinner" /></div>
            ) : (sessions?.items.length ?? 0) === 0 ? (
              <div className="empty-state"><Video size={28} /><p>No sessions found.</p></div>
            ) : (
              <>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Room ID</th><th>Type</th><th>Status</th><th>Duration</th><th>Created</th><th>Participants</th></tr></thead>
                    <tbody>
                      {(sessions?.items ?? []).map(s => {
                        const dur = s.started_at ? (s.ended_at ? new Date(s.ended_at).getTime() : Date.now()) - new Date(s.started_at).getTime() : null;
                        return (
                          <tr key={s.id} style={{ cursor: "pointer" }} onClick={() => setSelectedSession(s)}>
                            <td className="mono" style={{ fontSize: 12 }}>{s.external_room_id ?? s.rtc_room_name}</td>
                            <td><span className="badge badge-blue">{ROOM_TYPE_LABEL[s.room_type] ?? s.room_type}</span></td>
                            <td>{statusBadge(s.status)}</td>
                            <td style={{ color: "var(--text-muted)" }}>{dur ? fmtDuration(dur / 1000) : "—"}</td>
                            <td style={{ color: "var(--text-muted)" }}>{new Date(s.created_at).toLocaleString()}</td>
                            <td>
                              {s.status === "active" && (
                                <Link href={`/rooms/${s.id}/participants`} onClick={e => e.stopPropagation()} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--accent)" }}>
                                  <Users size={12} /> View <ExternalLink size={10} />
                                </Link>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {pages > 1 && (
                  <div className="pagination">
                    <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}><ChevronLeft size={14} /> Prev</button>
                    <span className="page-info">Page {page + 1} of {pages} · {sessions?.total} sessions</span>
                    <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>Next <ChevronRight size={14} /></button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {/* ── Usage tab ────────────────────────────────────────────────────────── */}
      {tab === "usage" && (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>Period:</span>
            {[7, 14, 30, 60, 90].map(d => (
              <button key={d} className={`btn btn-sm ${usagePeriod === d ? "btn-primary" : "btn-ghost"}`} onClick={() => setUsagePeriod(d)}>{d}d</button>
            ))}
            <span style={{ marginLeft: 8, fontSize: 13, color: "var(--text-muted)" }}>Granularity:</span>
            {["day", "hour"].map(g => (
              <button key={g} className={`btn btn-sm ${usageGranularity === g ? "btn-primary" : "btn-ghost"}`} onClick={() => setUsageGranularity(g)}>{g}</button>
            ))}
          </div>

          {usageLoading && !usageData ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : (
            <>
              {/* Usage stat cards */}
              {usageData && (
                <div className="stats-grid" style={{ marginBottom: 20 }}>
                  {[
                    { label: "Participant sessions", value: usageData.summary.total_participant_sessions.toLocaleString(), icon: <Users size={16} />,    color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
                    { label: "Total minutes",         value: fmtMinutes(usageData.summary.total_minutes),                   icon: <Clock size={16} />,    color: "#a78bfa", bg: "rgba(167,139,250,0.1)" },
                    { label: "Publisher minutes",     value: fmtMinutes(usageData.summary.publisher_minutes),               icon: <Mic size={16} />,      color: "#3fb950", bg: "rgba(63,185,80,0.1)" },
                    { label: "Viewer minutes",        value: fmtMinutes(usageData.summary.viewer_minutes),                  icon: <Eye size={16} />,      color: "#d29922", bg: "rgba(210,153,34,0.1)" },
                  ].map(s => (
                    <div className="stat-card" key={s.label}>
                      <div className="stat-card-icon" style={{ background: s.bg, color: s.color }}>{s.icon}</div>
                      <div className="stat-card-label">{s.label}</div>
                      <div className="stat-card-value" style={{ color: s.color, fontSize: 20 }}>{s.value}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Stacked bar chart */}
              {usageChartData.length > 0 && (
                <div className="panel" style={{ marginBottom: 20 }}>
                  <div className="panel-header"><h2>Publisher vs viewer minutes — {usagePeriod}d</h2></div>
                  <div className="panel-body" style={{ padding: "16px 8px 8px" }}>
                    <ResponsiveContainer width="100%" height={180}>
                      <BarChart data={usageChartData} margin={{ top: 0, right: 8, left: -10, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} allowDecimals={false} />
                        <Tooltip contentStyle={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                        <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="Publisher min" fill="#3fb950" radius={[0, 0, 0, 0]} stackId="a" />
                        <Bar dataKey="Viewer min"    fill="#3b82f6" radius={[3, 3, 0, 0]} stackId="a" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Participants table */}
              <div className="panel">
                <div className="panel-header">
                  <h2>Participant sessions</h2>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{participants?.total ?? 0} records</span>
                </div>
                {partLoading && !participants ? (
                  <div className="empty-state"><span className="spinner" /></div>
                ) : (participants?.items.length ?? 0) === 0 ? (
                  <div className="empty-state"><Activity size={28} /><p>No participant data yet. It populates as participants join sessions.</p></div>
                ) : (
                  <>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr><th>Identity</th><th>Role</th><th>Type</th><th>Room</th><th>Duration</th><th>Joined</th><th>Status</th></tr>
                        </thead>
                        <tbody>
                          {(participants?.items ?? []).map(p => (
                            <tr key={p.id}>
                              <td className="mono" style={{ fontSize: 12 }}>{p.identity}</td>
                              <td>
                                <span className={`badge ${p.is_publisher ? "badge-green" : "badge-blue"}`}>
                                  {p.is_publisher ? <><Mic size={9} /> publisher</> : <><Eye size={9} /> viewer</>}
                                </span>
                              </td>
                              <td><span className="badge badge-gray">{p.role}</span></td>
                              <td className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>{p.external_room_id}</td>
                              <td style={{ color: "var(--text-muted)" }}>{fmtDuration(p.duration_secs)}</td>
                              <td style={{ color: "var(--text-muted)", fontSize: 12 }}>{new Date(p.joined_at).toLocaleString()}</td>
                              <td>
                                {p.left_at
                                  ? <span className="badge badge-gray">left</span>
                                  : <span className="badge badge-green">active</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {partPages > 1 && (
                      <div className="pagination">
                        <button className="btn btn-ghost btn-sm" onClick={() => setPartPage(p => Math.max(0, p - 1))} disabled={partPage === 0}><ChevronLeft size={14} /> Prev</button>
                        <span className="page-info">Page {partPage + 1} of {partPages} · {participants?.total} records</span>
                        <button className="btn btn-ghost btn-sm" onClick={() => setPartPage(p => Math.min(partPages - 1, p + 1))} disabled={partPage >= partPages - 1}>Next <ChevronRight size={14} /></button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {usageChartData.length === 0 && !usageLoading && (
                <div className="empty-state" style={{ marginTop: 20 }}>
                  <Activity size={28} /><p>No usage data for this period. It populates as participants join and leave sessions.</p>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ── Rate limits tab ──────────────────────────────────────────────────── */}
      {tab === "rate-limits" && (
        <>
          {rlLoading && !rl ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : rl ? (
            <>
              {!rl.redis_available && (
                <div className="alert alert-warning" style={{ marginBottom: 16 }}>
                  <Info size={14} /> Redis unavailable — rate limiting is disabled. Counters show 0.
                </div>
              )}

              {rlMsg && (
                <div className={`alert alert-${rlMsg.type === "success" ? "success" : "error"}`} style={{ marginBottom: 16 }}>
                  {rlMsg.text}
                </div>
              )}

              {/* Current usage */}
              <div className="stats-grid" style={{ marginBottom: 24 }}>
                {([
                  {
                    label: "Sessions used",
                    cur: rl.current.sessions,
                    color: (rl.current.sessions.max - rl.current.sessions.count) < 5 ? "#ef4444" : "#3fb950",
                    bg: "rgba(63,185,80,0.1)",
                  },
                  {
                    label: "Tokens used",
                    cur: rl.current.tokens,
                    color: (rl.current.tokens.max - rl.current.tokens.count) < 10 ? "#ef4444" : "#3b82f6",
                    bg: "rgba(59,130,246,0.1)",
                  },
                ] as const).map(s => {
                  const remaining = s.cur.max - s.cur.count;
                  const resetDate = s.cur.resetAt ? new Date(s.cur.resetAt * 1000).toLocaleTimeString() : null;
                  return (
                    <div className="stat-card" key={s.label}>
                      <div className="stat-card-icon" style={{ background: s.bg, color: s.color }}><Gauge size={16} /></div>
                      <div className="stat-card-label">{s.label}</div>
                      <div className="stat-card-value" style={{ color: s.color, fontSize: 20 }}>{s.cur.count} / {s.cur.max}</div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                        {remaining} remaining{resetDate ? ` · resets ${resetDate}` : ""}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24 }}>
                {/* Effective limits */}
                <div className="panel">
                  <div className="panel-header"><h2>Effective limits</h2></div>
                  <div className="panel-body" style={{ padding: "12px 16px" }}>
                    <table style={{ width: "100%", fontSize: 13 }}>
                      <thead>
                        <tr>
                          <th style={{ textAlign: "left", color: "var(--text-muted)", fontWeight: 500, paddingBottom: 8 }}>Limit type</th>
                          <th style={{ textAlign: "right", color: "var(--text-muted)", fontWeight: 500, paddingBottom: 8 }}>Max</th>
                          <th style={{ textAlign: "right", color: "var(--text-muted)", fontWeight: 500, paddingBottom: 8 }}>Window</th>
                          <th style={{ textAlign: "right", color: "var(--text-muted)", fontWeight: 500, paddingBottom: 8 }}>Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(["sessions", "tokens"] as const).map(type => {
                          const hasOverride = rl.overrides[type] !== null;
                          return (
                            <tr key={type}>
                              <td style={{ padding: "6px 0", fontWeight: 500, textTransform: "capitalize" }}>{type}</td>
                              <td style={{ textAlign: "right" }}>{rl.effective[type].max}</td>
                              <td style={{ textAlign: "right", color: "var(--text-muted)" }}>{rl.effective[type].windowSecs}s</td>
                              <td style={{ textAlign: "right" }}>
                                <span className={`badge ${hasOverride ? "badge-yellow" : "badge-blue"}`}>
                                  {hasOverride ? "override" : "platform default"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <div style={{ marginTop: 12, fontSize: 11, color: "var(--text-muted)" }}>
                      Platform defaults — sessions: {rl.platform_defaults.sessions.max}/{rl.platform_defaults.sessions.windowSecs}s,
                      tokens: {rl.platform_defaults.tokens.max}/{rl.platform_defaults.tokens.windowSecs}s
                    </div>
                  </div>
                </div>

                {/* Override form */}
                <div className="panel">
                  <div className="panel-header"><h2>Override limits</h2></div>
                  <div className="panel-body" style={{ padding: "12px 16px" }}>
                    <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12 }}>
                      Leave blank to use the platform default. Changes take effect immediately.
                    </p>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      {[
                        { key: "sessions_max" as const,    label: "Sessions max",    placeholder: String(rl.platform_defaults.sessions.max) },
                        { key: "sessions_window" as const, label: "Sessions window (s)", placeholder: String(rl.platform_defaults.sessions.windowSecs) },
                        { key: "tokens_max" as const,      label: "Tokens max",      placeholder: String(rl.platform_defaults.tokens.max) },
                        { key: "tokens_window" as const,   label: "Tokens window (s)", placeholder: String(rl.platform_defaults.tokens.windowSecs) },
                      ].map(f => (
                        <div key={f.key}>
                          <label style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>{f.label}</label>
                          <input
                            className="form-input"
                            type="number"
                            min={1}
                            placeholder={`default: ${f.placeholder}`}
                            value={rlForm[f.key]}
                            onChange={e => setRlForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                            style={{ fontSize: 13, padding: "5px 8px" }}
                          />
                        </div>
                      ))}
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={rlSaving}
                        onClick={async () => {
                          setRlSaving(true); setRlMsg(null);
                          try {
                            const body: Record<string, number | null> = {};
                            for (const k of ["sessions_max", "sessions_window", "tokens_max", "tokens_window"] as const) {
                              body[k] = rlForm[k] !== "" ? Number(rlForm[k]) : null;
                            }
                            await apiPut(`/admin/apps/${id}/rate-limits`, body);
                            setRlMsg({ type: "success", text: "Rate limits updated." });
                            void loadRateLimits();
                          } catch (e) {
                            setRlMsg({ type: "error", text: e instanceof Error ? e.message : String(e) });
                          } finally { setRlSaving(false); }
                        }}
                      >
                        <Save size={13} /> {rlSaving ? "Saving…" : "Save overrides"}
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={rlSaving}
                        onClick={async () => {
                          if (!confirm("Reset all overrides and counters for this app to platform defaults?")) return;
                          setRlSaving(true); setRlMsg(null);
                          try {
                            await apiDelete(`/admin/apps/${id}/rate-limits`);
                            setRlMsg({ type: "success", text: "Overrides cleared and counters reset." });
                            void loadRateLimits();
                          } catch (e) {
                            setRlMsg({ type: "error", text: e instanceof Error ? e.message : String(e) });
                          } finally { setRlSaving(false); }
                        }}
                      >
                        <RotateCcw size={13} /> Reset to defaults
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </>
      )}

      {/* Session detail drawer */}
      <Drawer open={!!selectedSession} onClose={() => setSelectedSession(null)} title="Session detail" subtitle={selectedSession?.external_room_id ?? selectedSession?.id} width={500}>
        {selectedSession && (() => {
          const s = selectedSession;
          const dur = s.started_at ? (s.ended_at ? new Date(s.ended_at).getTime() : Date.now()) - new Date(s.started_at).getTime() : null;
          return (
            <>
              <DetailSection title="Session">
                <DetailRow label="Session ID"      value={s.id}                      mono copyable={s.id} />
                <DetailRow label="Room ID"         value={s.external_room_id ?? "—"} mono copyable={s.external_room_id ?? undefined} />
                <DetailRow label="Room ID"    value={s.rtc_room_name}        mono copyable={s.rtc_room_name} />
                <DetailRow label="Type"            value={ROOM_TYPE_LABEL[s.room_type] ?? s.room_type} />
                <DetailRow label="Status"          value={statusBadge(s.status)} />
                <DetailRow label="Host user"       value={s.host_user_id ?? "—"} mono={!!s.host_user_id} />
                <DetailRow label="Max participants" value={String(s.max_participants ?? "—")} />
              </DetailSection>
              <DetailSection title="Timing">
                <DetailRow label="Created"  value={new Date(s.created_at).toLocaleString()} />
                <DetailRow label="Started"  value={s.started_at ? new Date(s.started_at).toLocaleString() : "—"} />
                <DetailRow label="Ended"    value={s.ended_at ? new Date(s.ended_at).toLocaleString() : "—"} />
                <DetailRow label="Duration" value={fmtDuration(dur ? dur / 1000 : null)} />
              </DetailSection>
              {s.status === "active" && (
                <div style={{ marginTop: 12 }}>
                  <Link href={`/rooms/${s.id}/participants`} className="btn btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Users size={14} /> View participants
                  </Link>
                </div>
              )}
            </>
          );
        })()}
      </Drawer>
    </div>
  );
}
