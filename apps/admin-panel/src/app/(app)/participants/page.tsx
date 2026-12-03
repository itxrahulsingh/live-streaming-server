// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { Suspense } from "react";
import { useCallback, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Users, Mic, MicOff, Video, VideoOff, Monitor, Eye,
  Search, ChevronLeft, ChevronRight, X, AlertTriangle,
  Volume2, RefreshCw, ShieldCheck,
} from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useLive } from "@/lib/use-live";
import LiveIndicator from "@/components/LiveIndicator";

type Track = { sid: string; source: string; muted: boolean; type: number; name: string | null };
type Participant = {
  identity: string; name: string | null; state: number;
  joined_at: string | null; is_publisher: boolean; track_count: number;
  tracks: Track[]; metadata: string | null;
  permissions: { can_publish: boolean; can_subscribe: boolean; can_publish_data: boolean };
  audio_level: number; is_speaking: boolean;
};
type ParticipantPage = {
  participants: Participant[];
  total: number; total_in_room: number;
  publishers: number; viewers: number;
  session_status: string;
};
type SessionOption = { id: string; rtc_room_name: string; app_name: string; room_type: string; status: string };

const ROOM_TYPE_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group", voice_room: "Voice",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};

function trackBadge(source: string, muted: boolean) {
  const icon = source.includes("MICROPHONE") ? (muted ? <MicOff size={12} /> : <Mic size={12} />)
    : source.includes("CAMERA") ? (muted ? <VideoOff size={12} /> : <Video size={12} />)
    : source.includes("SCREEN") ? <Monitor size={12} />
    : <Eye size={12} />;
  const cls = muted ? "badge badge-gray" : "badge badge-green";
  const label = source.includes("MICROPHONE") ? "Mic"
    : source.includes("CAMERA") ? "Cam"
    : source.includes("SCREEN") ? "Screen"
    : source;
  return <span key={source} className={cls} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>{icon}{label}</span>;
}

function ParticipantDrawer({
  participant, sessionId, sessionStatus, onClose, onAction,
}: {
  participant: Participant; sessionId: string; sessionStatus: string;
  onClose: () => void; onAction: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState(participant.is_publisher ? "guest" : "viewer");
  const isActive = sessionStatus === "active" || sessionStatus === "pending";

  async function doMute(muted: boolean) {
    setBusy(true); setMsg(null);
    try {
      const token = getToken()!;
      await apiPost(`/admin/rooms/${sessionId}/participants/${encodeURIComponent(participant.identity)}/mute`, { muted, tracks: ["microphone", "camera"] }, token);
      setMsg(muted ? "Muted microphone & camera" : "Unmuted microphone & camera");
      onAction();
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function doKick() {
    if (!confirm(`Kick "${participant.identity}" from the session?`)) return;
    setBusy(true); setMsg(null);
    try {
      const token = getToken()!;
      await apiPost(`/admin/rooms/${sessionId}/participants/${encodeURIComponent(participant.identity)}/kick`, {}, token);
      setMsg("Participant removed");
      onAction();
      setTimeout(onClose, 1200);
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function doChangeRole() {
    setBusy(true); setMsg(null);
    try {
      const token = getToken()!;
      await apiPost(`/admin/rooms/${sessionId}/participants/${encodeURIComponent(participant.identity)}/role`, { role: selectedRole }, token);
      setMsg(`Role changed to ${selectedRole}`);
      onAction();
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  const isMuted = !participant.tracks.some(t => t.source.includes("MICROPHONE") && !t.muted);

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer" onClick={e => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2 style={{ marginBottom: 2 }}>{participant.name || participant.identity}</h2>
            <div className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>{participant.identity}</div>
          </div>
          <button className="btn btn-ghost" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="drawer-body">
          {msg && <div className={`alert ${msg.includes("failed") || msg.includes("Error") ? "alert-error" : "alert-info"}`} style={{ marginBottom: 12 }}>{msg}</div>}

          {/* Status */}
          <div className="detail-grid">
            <span className="detail-label">Status</span>
            <span>
              {participant.is_speaking && <span style={{ color: "var(--accent)", marginRight: 6, display: "inline-flex", alignItems: "center", gap: 3 }}><Volume2 size={12} /> Speaking</span>}
              {participant.is_publisher
                ? <span className="badge badge-blue">Publisher</span>
                : <span className="badge badge-gray">Viewer</span>}
            </span>
            <span className="detail-label">Joined at</span>
            <span>{participant.joined_at ? new Date(participant.joined_at).toLocaleString() : "—"}</span>
            <span className="detail-label">Audio level</span>
            <span>
              <div style={{ width: 100, height: 6, background: "var(--bg)", borderRadius: 3, overflow: "hidden", display: "inline-block" }}>
                <div style={{ height: "100%", width: `${Math.round(participant.audio_level * 100)}%`, background: "var(--accent)", borderRadius: 3 }} />
              </div>
            </span>
            <span className="detail-label">Permissions</span>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {participant.permissions.can_publish && <span className="badge badge-green">Publish</span>}
              {participant.permissions.can_subscribe && <span className="badge badge-blue">Subscribe</span>}
              {participant.permissions.can_publish_data && <span className="badge badge-gray">Data</span>}
            </span>
          </div>

          {/* Tracks */}
          <div style={{ marginTop: 20 }}>
            <div style={{ fontWeight: 600, marginBottom: 10, fontSize: 13 }}>Tracks ({participant.tracks.length})</div>
            {participant.tracks.length === 0
              ? <div className="empty-state" style={{ padding: 16 }}><p>No active tracks</p></div>
              : participant.tracks.map(t => (
                <div key={t.sid} className="detail-grid" style={{ marginBottom: 8, background: "var(--bg)", borderRadius: 6, padding: "8px 12px" }}>
                  <span className="detail-label">Source</span><span>{trackBadge(t.source, t.muted)}</span>
                  <span className="detail-label">SID</span><span className="mono" style={{ fontSize: 11 }}>{t.sid}</span>
                  {t.name && <><span className="detail-label">Name</span><span>{t.name}</span></>}
                </div>
              ))
            }
          </div>

          {/* Metadata */}
          {participant.metadata && (
            <div style={{ marginTop: 20 }}>
              <div style={{ fontWeight: 600, marginBottom: 8, fontSize: 13 }}>Metadata</div>
              <pre className="mono" style={{ background: "var(--bg)", borderRadius: 6, padding: 10, fontSize: 11, overflowX: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                {(() => { try { return JSON.stringify(JSON.parse(participant.metadata), null, 2); } catch { return participant.metadata; } })()}
              </pre>
            </div>
          )}

          {/* Role change */}
          {isActive && (
            <div style={{ marginTop: 20 }}>
              <div style={{ fontWeight: 600, marginBottom: 10, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                <ShieldCheck size={14} /> Change role
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <select
                  value={selectedRole}
                  onChange={e => setSelectedRole(e.target.value)}
                  className="form-input"
                  style={{ width: "auto", fontSize: 13, padding: "5px 8px" }}
                >
                  <option value="host">Host — publish + moderate</option>
                  <option value="co_host">Co-host — publish alongside host</option>
                  <option value="guest">Guest — publish</option>
                  <option value="viewer">Viewer — receive only</option>
                  <option value="moderator">Moderator — publish + kick/mute</option>
                </select>
                <button className="btn btn-secondary btn-sm" onClick={() => void doChangeRole()} disabled={busy}>
                  Apply
                </button>
              </div>
            </div>
          )}

          {/* Actions */}
          {isActive && (
            <div style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn btn-secondary" onClick={() => void doMute(!isMuted)} disabled={busy}>
                {isMuted ? <><Mic size={14} /> Unmute</> : <><MicOff size={14} /> Mute</>}
              </button>
              <button className="btn btn-danger" onClick={() => void doKick()} disabled={busy}>
                Kick participant
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ParticipantsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initSession = searchParams.get("session_id") ?? "";

  const [sessionId, setSessionId] = useState(initSession);
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "publisher" | "viewer">("all");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Participant | null>(null);
  const limit = 50;

  // Load active sessions for the selector
  useEffect(() => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    apiGet<{ items: SessionOption[] }>("/admin/rooms?limit=100&status=active", token)
      .then(r => { setSessions(r.items); if (!sessionId && r.items.length > 0) setSessionId(r.items[0].id); })
      .catch(() => {})
      .finally(() => setSessionsLoading(false));
  }, []);

  const fetcher = useCallback(async () => {
    if (!sessionId) return null;
    const token = getToken();
    if (!token) throw new ApiError(401, "UNAUTHORIZED", "");
    const qs = new URLSearchParams({
      limit: String(limit),
      offset: String(page * limit),
      role: roleFilter,
    });
    if (search) qs.set("search", search);
    return apiGet<ParticipantPage>(`/admin/rooms/${sessionId}/participants?${qs}`, token);
  }, [sessionId, page, roleFilter, search]);

  const { data, error, loading, lastAt, refresh } = useLive(fetcher, 5_000);

  useEffect(() => {
    if (error?.includes("401")) router.push("/login");
  }, [error, router]);

  // Reset page when filters change
  useEffect(() => { setPage(0); }, [sessionId, roleFilter, search]);

  const participants = data?.participants ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / limit);

  const currentSession = sessions.find(s => s.id === sessionId);
  const isActive = currentSession?.status === "active" || currentSession?.status === "pending";

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Participants</h1>
          <div className="subtitle">Live participant management — refreshes every 5s</div>
        </div>
        <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={refresh} />
      </div>

      {error && !error.includes("401") && <div className="alert alert-error">{error}</div>}

      {/* Session selector + filters */}
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-body" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ flex: "1 1 220px" }}>
            <label style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>Session</label>
            {sessionsLoading ? (
              <div className="form-input" style={{ color: "var(--text-muted)" }}>Loading sessions…</div>
            ) : sessions.length === 0 ? (
              <div className="form-input" style={{ color: "var(--text-muted)" }}>No active sessions</div>
            ) : (
              <select value={sessionId} onChange={e => setSessionId(e.target.value)} className="form-input">
                {sessions.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.app_name} — {ROOM_TYPE_LABEL[s.room_type] ?? s.room_type} — {s.rtc_room_name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ flex: "1 1 180px" }}>
            <label style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>Search</label>
            <div style={{ position: "relative" }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
              <input
                type="text" placeholder="identity or name…"
                value={search} onChange={e => setSearch(e.target.value)}
                className="form-input" style={{ paddingLeft: 32 }}
              />
            </div>
          </div>

          <div style={{ flex: "0 0 auto" }}>
            <label style={{ fontSize: 11, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>Role</label>
            <select value={roleFilter} onChange={e => setRoleFilter(e.target.value as "all" | "publisher" | "viewer")} className="form-input">
              <option value="all">All</option>
              <option value="publisher">Publishers</option>
              <option value="viewer">Viewers</option>
            </select>
          </div>
        </div>
      </div>

      {/* Summary row */}
      {data && (
        <div className="stats-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", marginBottom: 16 }}>
          {[
            { label: "In room", value: data.total_in_room, color: "#3b82f6" },
            { label: "Publishers", value: data.publishers, color: "#3fb950" },
            { label: "Viewers", value: data.viewers, color: "#a78bfa" },
            { label: "Filtered", value: total, color: "#d29922" },
          ].map(c => (
            <div className="stat-card" key={c.label}>
              <div className="stat-card-label">{c.label}</div>
              <div className="stat-card-value" style={{ color: c.color }}>{c.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Ended session warning */}
      {data?.session_status && !isActive && (
        <div className="alert alert-warning" style={{ marginBottom: 12, display: "flex", gap: 8, alignItems: "center" }}>
          <AlertTriangle size={16} /> Session has ended — participant list is empty.
        </div>
      )}

      {/* Participant table */}
      <div className="panel">
        <div className="panel-header">
          <h2>
            {currentSession ? (
              <><span className="badge badge-blue" style={{ marginRight: 8 }}>{currentSession.rtc_room_name}</span>Participants</>
            ) : "Participants"}
          </h2>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{total} total</span>
            <button className="btn btn-ghost btn-sm" onClick={refresh} disabled={loading}>
              <RefreshCw size={14} className={loading ? "spin" : ""} />
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="empty-state"><span className="spinner" /></div>
        ) : !sessionId ? (
          <div className="empty-state"><Users size={28} /><p>Select an active session above</p></div>
        ) : participants.length === 0 ? (
          <div className="empty-state"><Users size={28} /><p>No participants found</p></div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Identity</th>
                    <th>Name</th>
                    <th>Tracks</th>
                    <th>Role</th>
                    <th>Joined</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {participants.map(p => (
                    <tr
                      key={p.identity}
                      onClick={() => setSelected(p)}
                      style={{ cursor: "pointer" }}
                      className={selected?.identity === p.identity ? "row-selected" : ""}
                    >
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {p.is_speaking && <Volume2 size={12} style={{ color: "var(--accent)", flexShrink: 0 }} />}
                          <span className="mono" style={{ fontSize: 12 }}>{p.identity}</span>
                        </div>
                      </td>
                      <td>{p.name || <span style={{ color: "var(--text-dim)" }}>—</span>}</td>
                      <td style={{ display: "flex", gap: 4, flexWrap: "wrap", paddingTop: 10 }}>
                        {p.tracks.length === 0
                          ? <span className="badge badge-gray"><Eye size={10} /> viewer</span>
                          : p.tracks.map(t => trackBadge(t.source, t.muted))
                        }
                      </td>
                      <td>
                        {p.is_publisher
                          ? <span className="badge badge-blue">Publisher</span>
                          : <span className="badge badge-gray">Viewer</span>}
                      </td>
                      <td style={{ color: "var(--text-muted)", fontSize: 12 }}>
                        {p.joined_at ? new Date(p.joined_at).toLocaleTimeString() : "—"}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button className="btn btn-ghost btn-sm" onClick={e => { e.stopPropagation(); setSelected(p); }}>
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="pagination">
                <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => p - 1)} disabled={page === 0}>
                  <ChevronLeft size={14} />
                </button>
                <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  Page {page + 1} of {totalPages} — {total} participants
                </span>
                <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages - 1}>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Detail drawer */}
      {selected && sessionId && (
        <ParticipantDrawer
          participant={selected}
          sessionId={sessionId}
          sessionStatus={data?.session_status ?? "unknown"}
          onClose={() => setSelected(null)}
          onAction={refresh}
        />
      )}
    </div>
  );
}

export default function ParticipantsPage() {
  return (
    <Suspense fallback={<div className="page"><div className="empty-state"><span className="spinner" /></div></div>}>
      <ParticipantsContent />
    </Suspense>
  );
}
