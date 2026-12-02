// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import {
  Users, ChevronLeft, ChevronRight, Search, AlertCircle,
  MicOff, Mic, UserX, Video, VideoOff, Monitor, RefreshCw, ArrowLeft,
} from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";

type Track = { sid: string; source: string; muted: boolean; type: number; name: string | null };
type Participant = {
  identity: string; name: string | null; state: number;
  joined_at: string | null; is_publisher: boolean; track_count: number;
  tracks: Track[];
  permissions: { can_publish: boolean; can_subscribe: boolean; can_publish_data: boolean };
  metadata: string | null;
  audio_level: number; is_speaking: boolean;
};
type ParticipantsResponse = {
  participants: Participant[];
  total: number;
  total_in_room: number;
  publishers: number;
  viewers: number;
  session_status: string;
};

const PAGE_SIZE = 50;

function trackIcon(source: string, muted: boolean) {
  if (source === "MICROPHONE") return muted ? <MicOff size={12} /> : <Mic size={12} />;
  if (source === "CAMERA")     return muted ? <VideoOff size={12} /> : <Video size={12} />;
  if (source === "SCREEN_SHARE") return <Monitor size={12} />;
  return null;
}

function statePill(state: number) {
  const labels: Record<number, [string, string]> = {
    0: ["JOINED",       "badge-green"],
    1: ["ACTIVE",       "badge-green"],
    2: ["DISCONNECTED", "badge-red"],
  };
  const [label, cls] = labels[state] ?? ["UNKNOWN", "badge-gray"];
  return <span className={`badge ${cls}`}>{label}</span>;
}

export default function ParticipantsPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = use(params);
  const router = useRouter();
  const [data, setData] = useState<ParticipantsResponse | null>(null);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Participant | null>(null);
  const [acting, setActing] = useState<string | null>(null);

  const load = useCallback(async (p: number, q: string, role: string) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(p * PAGE_SIZE),
        role,
      });
      if (q) qs.set("search", q);
      const d = await apiGet<ParticipantsResponse>(
        `/admin/rooms/${sessionId}/participants?${qs}`,
        token,
      );
      setData(d);
      setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load participants.");
    } finally { setLoading(false); }
  }, [sessionId, router]);

  useEffect(() => { void load(page, search, roleFilter); }, [load, page, search, roleFilter]);

  // Live refresh every 10s for active sessions
  useEffect(() => {
    if (data?.session_status !== "active") return;
    const id = setInterval(() => void load(page, search, roleFilter), 10_000);
    return () => clearInterval(id);
  }, [data?.session_status, load, page, search, roleFilter]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearch(searchInput);
    setPage(0);
  }

  async function mute(identity: string, muted: boolean) {
    const token = getToken();
    if (!token) return;
    setActing(identity + ":mute");
    try {
      await apiPost(`/admin/rooms/${sessionId}/participants/${encodeURIComponent(identity)}/mute`, { muted }, token);
      void load(page, search, roleFilter);
      if (selected?.identity === identity) setSelected(null);
    } catch { setError("Failed to mute participant."); }
    finally { setActing(null); }
  }

  async function kick(identity: string) {
    const token = getToken();
    if (!token) return;
    if (!confirm(`Remove "${identity}" from the session?`)) return;
    setActing(identity + ":kick");
    try {
      await apiPost(`/admin/rooms/${sessionId}/participants/${encodeURIComponent(identity)}/kick`, {}, token);
      void load(page, search, roleFilter);
      if (selected?.identity === identity) setSelected(null);
    } catch { setError("Failed to remove participant."); }
    finally { setActing(null); }
  }

  const isLive = data?.session_status === "active" || data?.session_status === "pending";
  const pages = Math.ceil((data?.total ?? 0) / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <button className="btn btn-ghost btn-sm" onClick={() => router.back()} style={{ marginBottom: 8 }}>
            <ArrowLeft size={14} /> Back
          </button>
          <h1>Participants</h1>
          <div className="subtitle">
            Session <code style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{sessionId.slice(0, 8)}…</code>
            {data && (
              <> · <strong style={{ color: "var(--text)" }}>{data.total_in_room}</strong> in room
                · <span style={{ color: "var(--green)" }}>{data.publishers} publishing</span>
                · <span style={{ color: "var(--text-muted)" }}>{data.viewers} viewing</span>
              </>
            )}
          </div>
        </div>
        <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={() => void load(page, search, roleFilter)} />
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        <form onSubmit={submitSearch} style={{ display: "flex", gap: 8, flex: 1, minWidth: 200 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-dim)" }} />
            <input
              className="form-input"
              style={{ paddingLeft: 32 }}
              placeholder="Search by identity or name…"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-ghost btn-sm">Search</button>
          {search && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSearch(""); setSearchInput(""); setPage(0); }}>Clear</button>}
        </form>
        <select value={roleFilter} onChange={e => { setRoleFilter(e.target.value); setPage(0); }} className="form-input" style={{ width: "auto" }}>
          <option value="all">All roles</option>
          <option value="publisher">Publishers only</option>
          <option value="viewer">Viewers only</option>
        </select>
      </div>

      {/* Participant grid */}
      {loading && !data ? (
        <div className="empty-state"><span className="spinner" /></div>
      ) : (data?.participants.length ?? 0) === 0 ? (
        <div className="empty-state"><Users size={32} /><p>{search ? "No participants match your search." : "No participants in this session."}</p></div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10, marginBottom: 20 }}>
          {(data?.participants ?? []).map(p => {
            const isMuted = p.tracks.filter(t => t.source === "MICROPHONE").every(t => t.muted);
            const hasAudio = p.tracks.some(t => t.source === "MICROPHONE");
            const hasVideo = p.tracks.some(t => t.source === "CAMERA");
            const hasScreen = p.tracks.some(t => t.source === "SCREEN_SHARE");

            return (
              <div
                key={p.identity}
                onClick={() => setSelected(p)}
                style={{
                  background: "var(--bg-card)", border: `1px solid ${p.is_speaking ? "rgba(63,185,80,0.4)" : "var(--border)"}`,
                  borderRadius: 10, padding: "12px 14px", cursor: "pointer",
                  transition: "border-color 0.15s, background 0.1s",
                  boxShadow: p.is_speaking ? "0 0 0 1px rgba(63,185,80,0.2)" : "none",
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {p.name ?? p.identity}
                      {p.is_speaking && <span style={{ marginLeft: 6, fontSize: 10, color: "var(--green)" }}>● speaking</span>}
                    </div>
                    {p.name && (
                      <div style={{ fontSize: 11, color: "var(--text-dim)", fontFamily: "var(--font-mono)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {p.identity}
                      </div>
                    )}
                  </div>
                  {statePill(p.state)}
                </div>

                {/* Track badges */}
                <div style={{ display: "flex", gap: 5, marginTop: 10, flexWrap: "wrap" }}>
                  {hasAudio && (
                    <span className={`badge ${isMuted ? "badge-red" : "badge-green"}`} style={{ fontSize: 10, gap: 4 }}>
                      {isMuted ? <MicOff size={10} /> : <Mic size={10} />}
                      {isMuted ? "muted" : "mic"}
                    </span>
                  )}
                  {hasVideo && <span className="badge badge-blue" style={{ fontSize: 10, gap: 4 }}><Video size={10} /> camera</span>}
                  {hasScreen && <span className="badge badge-blue" style={{ fontSize: 10, gap: 4 }}><Monitor size={10} /> screen</span>}
                  {!p.is_publisher && <span className="badge badge-gray" style={{ fontSize: 10 }}>viewer</span>}
                  {p.track_count > 0 && <span className="badge badge-gray" style={{ fontSize: 10 }}>{p.track_count} track{p.track_count !== 1 ? "s" : ""}</span>}
                </div>

                {/* Quick actions */}
                {isLive && (
                  <div style={{ display: "flex", gap: 6, marginTop: 10 }} onClick={e => e.stopPropagation()}>
                    {hasAudio && (
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ flex: 1, justifyContent: "center", fontSize: 11 }}
                        disabled={acting === p.identity + ":mute"}
                        onClick={() => void mute(p.identity, !isMuted)}
                        title={isMuted ? "Unmute" : "Mute"}
                      >
                        {acting === p.identity + ":mute" ? <span className="spinner" style={{ width: 11, height: 11 }} /> : isMuted ? <><Mic size={11} /> Unmute</> : <><MicOff size={11} /> Mute</>}
                      </button>
                    )}
                    <button
                      className="btn btn-danger btn-sm"
                      style={{ flex: 1, justifyContent: "center", fontSize: 11 }}
                      disabled={acting === p.identity + ":kick"}
                      onClick={() => void kick(p.identity)}
                      title="Remove"
                    >
                      {acting === p.identity + ":kick" ? <span className="spinner" style={{ width: 11, height: 11 }} /> : <><UserX size={11} /> Remove</>}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {pages > 1 && (
        <div className="pagination">
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}><ChevronLeft size={14} /> Prev</button>
          <span className="page-info">Page {page + 1} of {pages} · {data?.total} participants</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>Next <ChevronRight size={14} /></button>
        </div>
      )}

      {/* Participant detail drawer */}
      <Drawer open={!!selected} onClose={() => setSelected(null)} title="Participant detail" subtitle={selected?.name ?? selected?.identity} width={500}>
        {selected && (
          <>
            <DetailSection title="Identity">
              <DetailRow label="Identity"    value={selected.identity}           mono copyable={selected.identity} />
              <DetailRow label="Display name" value={selected.name ?? "—"} />
              <DetailRow label="State"       value={statePill(selected.state)} />
              <DetailRow label="Joined at"   value={selected.joined_at ? new Date(selected.joined_at).toLocaleString() : "—"} />
              <DetailRow label="Speaking"    value={selected.is_speaking ? "Yes" : "No"} />
              <DetailRow label="Metadata"    value={selected.metadata ?? "—"} mono={!!selected.metadata} />
            </DetailSection>

            <DetailSection title="Permissions">
              <DetailRow label="Can publish"      value={selected.permissions.can_publish ? "✓ Yes" : "✗ No"} />
              <DetailRow label="Can subscribe"    value={selected.permissions.can_subscribe ? "✓ Yes" : "✗ No"} />
              <DetailRow label="Can publish data" value={selected.permissions.can_publish_data ? "✓ Yes" : "✗ No"} />
            </DetailSection>

            <DetailSection title={`Tracks (${selected.tracks.length})`}>
              {selected.tracks.length === 0 ? (
                <div style={{ color: "var(--text-dim)", fontSize: 13, padding: "8px 0" }}>No active tracks.</div>
              ) : selected.tracks.map(t => (
                <div key={t.sid} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ color: t.muted ? "var(--red)" : "var(--green)" }}>{trackIcon(t.source, t.muted)}</span>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 500 }}>{t.source}</div>
                      <div style={{ fontSize: 11, color: "var(--text-dim)", fontFamily: "var(--font-mono)" }}>{t.sid}</div>
                    </div>
                  </div>
                  <span className={`badge ${t.muted ? "badge-red" : "badge-green"}`} style={{ fontSize: 10 }}>{t.muted ? "muted" : "live"}</span>
                </div>
              ))}
            </DetailSection>

            {isLive && (
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                {selected.tracks.some(t => t.source === "MICROPHONE") && (
                  <button
                    className="btn btn-ghost"
                    style={{ flex: 1, justifyContent: "center" }}
                    disabled={acting === selected.identity + ":mute"}
                    onClick={() => {
                      const isMuted = selected.tracks.filter(t => t.source === "MICROPHONE").every(t => t.muted);
                      void mute(selected.identity, !isMuted);
                    }}
                  >
                    {selected.tracks.filter(t => t.source === "MICROPHONE").every(t => t.muted) ? <><Mic size={14} /> Unmute</> : <><MicOff size={14} /> Mute</>}
                  </button>
                )}
                <button
                  className="btn btn-danger"
                  style={{ flex: 1, justifyContent: "center" }}
                  disabled={acting === selected.identity + ":kick"}
                  onClick={() => void kick(selected.identity)}
                >
                  <UserX size={14} /> Remove
                </button>
              </div>
            )}
          </>
        )}
      </Drawer>
    </div>
  );
}
