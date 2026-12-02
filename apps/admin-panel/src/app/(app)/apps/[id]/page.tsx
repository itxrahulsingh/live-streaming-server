// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Video, TrendingUp, Clock, AlertCircle,
  ChevronLeft, ChevronRight, Users, ExternalLink,
} from "lucide-react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, Cell,
} from "recharts";
import { apiGet, ApiError } from "@/lib/api";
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
  livekit_room_name: string; status: string; host_user_id: string | null;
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
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export default function AppDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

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

  const loadApp = useCallback(async () => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true);
    setError(null);
    try {
      const [appData, analyticsData] = await Promise.all([
        apiGet<AppDetail>(`/admin/apps/${id}`, token),
        apiGet<Analytics>(`/admin/apps/${id}/analytics?days=${period}&granularity=${granularity}`, token),
      ]);
      setApp(appData);
      setAnalytics(analyticsData);
      setLastAt(new Date());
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
    } catch { /* sessions error is non-fatal */ }
    finally { setSessionsLoading(false); }
  }, [id, page, statusFilter, typeFilter]);

  useEffect(() => { void loadApp(); }, [loadApp]);
  useEffect(() => { void loadSessions(); }, [loadSessions]);

  const trendData = (analytics?.buckets ?? []).map(b => ({
    name: granularity === "hour"
      ? new Date(b.bucket).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : new Date(b.bucket).toLocaleDateString([], { month: "short", day: "numeric" }),
    Sessions: b.total,
    Active: b.active,
  }));

  const byTypeData = (analytics?.by_type ?? []).map(r => ({
    name: ROOM_TYPE_LABEL[r.room_type] ?? r.room_type,
    value: r.n,
  }));

  const pages = Math.ceil((sessions?.total ?? 0) / PAGE_SIZE);

  if (loading && !app) {
    return <div className="page"><div className="empty-state"><span className="spinner" /></div></div>;
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <button className="btn btn-ghost btn-sm" onClick={() => router.back()} style={{ marginBottom: 8 }}>
            <ArrowLeft size={14} /> Apps
          </button>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {app?.name}
            {app && statusBadge(app.status)}
          </h1>
          <div className="subtitle">
            ID: <code style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{id}</code>
            {" · "}Credential prefix: <code style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{app?.credential_prefix}…</code>
          </div>
        </div>
        <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={loadApp} />
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      {/* Stat cards */}
      {app && (
        <div className="stats-grid" style={{ marginBottom: 20 }}>
          {[
            { label: "Total sessions",  value: app.stats.total_sessions,  icon: <Video size={16} />,        color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
            { label: "Active now",      value: app.stats.active_sessions,  icon: <TrendingUp size={16} />,   color: "#3fb950", bg: "rgba(63,185,80,0.1)" },
            { label: "Sessions today",  value: app.stats.sessions_today,   icon: <TrendingUp size={16} />,   color: "#a78bfa", bg: "rgba(167,139,250,0.1)" },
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

      {/* Analytics controls */}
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

      {/* Charts */}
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

      {/* Top rooms */}
      {(analytics?.top_rooms ?? []).length > 0 && (
        <div className="panel" style={{ marginBottom: 20 }}>
          <div className="panel-header"><h2>Recent rooms</h2></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Room ID</th><th>Type</th><th>Status</th><th>Duration</th><th>Created</th><th></th></tr>
              </thead>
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

      {/* Sessions list */}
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
                <thead>
                  <tr><th>Room ID</th><th>Type</th><th>Status</th><th>Duration</th><th>Created</th><th>Participants</th></tr>
                </thead>
                <tbody>
                  {(sessions?.items ?? []).map(s => {
                    const dur = s.started_at
                      ? (s.ended_at ? new Date(s.ended_at).getTime() : Date.now()) - new Date(s.started_at).getTime()
                      : null;
                    return (
                      <tr key={s.id} style={{ cursor: "pointer" }} onClick={() => setSelectedSession(s)}>
                        <td className="mono" style={{ fontSize: 12 }}>{s.external_room_id ?? s.livekit_room_name}</td>
                        <td><span className="badge badge-blue">{ROOM_TYPE_LABEL[s.room_type] ?? s.room_type}</span></td>
                        <td>{statusBadge(s.status)}</td>
                        <td style={{ color: "var(--text-muted)" }}>{dur ? fmtDuration(dur / 1000) : "—"}</td>
                        <td style={{ color: "var(--text-muted)" }}>{new Date(s.created_at).toLocaleString()}</td>
                        <td>
                          {s.status === "active" && (
                            <Link
                              href={`/rooms/${s.id}/participants`}
                              onClick={e => e.stopPropagation()}
                              style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--accent)" }}
                            >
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

      {/* Session detail drawer */}
      <Drawer open={!!selectedSession} onClose={() => setSelectedSession(null)} title="Session detail" subtitle={selectedSession?.external_room_id ?? selectedSession?.id} width={500}>
        {selectedSession && (() => {
          const s = selectedSession;
          const dur = s.started_at
            ? (s.ended_at ? new Date(s.ended_at).getTime() : Date.now()) - new Date(s.started_at).getTime()
            : null;
          return (
            <>
              <DetailSection title="Session">
                <DetailRow label="Session ID"      value={s.id}                      mono copyable={s.id} />
                <DetailRow label="Room ID"         value={s.external_room_id ?? "—"} mono copyable={s.external_room_id ?? undefined} />
                <DetailRow label="LiveKit room"    value={s.livekit_room_name}        mono copyable={s.livekit_room_name} />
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
