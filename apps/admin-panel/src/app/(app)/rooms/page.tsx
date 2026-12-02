// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Video, ChevronLeft, ChevronRight, AlertCircle, Users, MicOff, Mic, UserX, RefreshCw, ExternalLink } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";
import Link from "next/link";

type Room = {
  id: string; app_id: string; app_name: string; external_room_id: string;
  room_type: string; livekit_room_name: string; status: string;
  host_user_id: string; max_participants: number | null;
  idempotency_key: string | null;
  started_at: string | null; ended_at: string | null;
  created_at: string; updated_at: string;
};

type Track = { sid: string; source: string; muted: boolean; type: number };
type Participant = {
  identity: string; name: string | null; state: number;
  joined_at: string | null; is_publisher: boolean;
  tracks: Track[];
  permissions: { can_publish: boolean; can_subscribe: boolean; can_publish_data: boolean };
  metadata: string | null;
};

type PagedResponse = { items: Room[]; total: number };
type ParticipantsResponse = { participants: Participant[]; total: number; error?: string };

const PAGE_SIZE = 20;
const ROOM_TYPES = ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"];
const ROOM_TYPE_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group call", voice_room: "Voice room",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};

function statusBadge(s: string) {
  const cls = s === "active" ? "badge-green" : s === "pending" ? "badge-yellow" : s === "error" ? "badge-red" : "badge-gray";
  return <span className={`badge ${cls}`}>{s}</span>;
}

function duration(start: string | null, end: string | null) {
  if (!start) return "—";
  const ms = new Date(end ?? Date.now()).getTime() - new Date(start).getTime();
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

function ParticipantList({ sessionId, roomStatus }: { sessionId: string; roomStatus: string }) {
  const router = useRouter();
  const [data, setData] = useState<ParticipantsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true);
    try {
      const d = await apiGet<ParticipantsResponse>(`/admin/rooms/${sessionId}/participants`, token);
      setData(d);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load participants.");
    } finally { setLoading(false); }
  }, [sessionId, router]);

  useEffect(() => { void load(); }, [load]);

  async function mute(identity: string, muted: boolean) {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setActing(identity + ":mute");
    try {
      await apiPost(`/admin/rooms/${sessionId}/participants/${encodeURIComponent(identity)}/mute`, { muted }, token);
      void load();
    } catch { setError(`Failed to ${muted ? "mute" : "unmute"} participant.`); }
    finally { setActing(null); }
  }

  async function kick(identity: string) {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    if (!confirm(`Remove "${identity}" from the session?`)) return;
    setActing(identity + ":kick");
    try {
      await apiPost(`/admin/rooms/${sessionId}/participants/${encodeURIComponent(identity)}/kick`, {}, token);
      void load();
    } catch { setError("Failed to remove participant."); }
    finally { setActing(null); }
  }

  const isLive = roomStatus === "active" || roomStatus === "pending";

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-dim)" }}>
          Participants {data ? `(${data.total})` : ""}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={12} style={loading ? { animation: "spin 0.7s linear infinite" } : {}} />
        </button>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 8, fontSize: 12 }}><AlertCircle size={12} />{error}</div>}

      {loading ? (
        <div style={{ textAlign: "center", padding: 20 }}><span className="spinner" /></div>
      ) : !data || data.participants.length === 0 ? (
        <div style={{ textAlign: "center", padding: "20px 0", color: "var(--text-dim)", fontSize: 13 }}>
          <Users size={24} style={{ opacity: 0.3, display: "block", margin: "0 auto 8px" }} />
          {isLive ? "No participants currently in the room." : "Session ended — no live participants."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {data.participants.map(p => {
            const isMuted = p.tracks.filter(t => t.source === "MICROPHONE").every(t => t.muted);
            const hasAudio = p.tracks.some(t => t.source === "MICROPHONE");
            const hasVideo = p.tracks.some(t => t.source === "CAMERA");

            return (
              <div key={p.identity} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "10px 12px", background: "var(--bg)",
                borderRadius: 8, border: "1px solid var(--border)", gap: 8,
              }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.name ?? p.identity}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-dim)", fontFamily: "var(--font-mono)", marginTop: 2 }}>
                    {p.name ? p.identity : null}
                  </div>
                  <div style={{ display: "flex", gap: 4, marginTop: 4, flexWrap: "wrap" }}>
                    {hasAudio && (
                      <span className={`badge ${isMuted ? "badge-red" : "badge-green"}`} style={{ fontSize: 10 }}>
                        {isMuted ? "muted" : "mic on"}
                      </span>
                    )}
                    {hasVideo && <span className="badge badge-blue" style={{ fontSize: 10 }}>camera</span>}
                    {p.tracks.some(t => t.source === "SCREEN_SHARE") && (
                      <span className="badge badge-blue" style={{ fontSize: 10 }}>screen</span>
                    )}
                    {!p.is_publisher && <span className="badge badge-gray" style={{ fontSize: 10 }}>viewer</span>}
                  </div>
                </div>

                {isLive && (
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {hasAudio && (
                      <button
                        className="btn btn-ghost btn-sm"
                        title={isMuted ? "Unmute" : "Mute audio"}
                        disabled={acting === p.identity + ":mute"}
                        onClick={() => void mute(p.identity, !isMuted)}
                      >
                        {acting === p.identity + ":mute" ? <span className="spinner" style={{ width: 12, height: 12 }} /> : isMuted ? <Mic size={13} /> : <MicOff size={13} />}
                      </button>
                    )}
                    <button
                      className="btn btn-danger btn-sm"
                      title="Remove from session"
                      disabled={acting === p.identity + ":kick"}
                      onClick={() => void kick(p.identity)}
                    >
                      {acting === p.identity + ":kick" ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <UserX size={13} />}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function RoomsPage() {
  const router = useRouter();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [terminating, setTerminating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt] = useState<Date | null>(null);
  const [selected, setSelected] = useState<Room | null>(null);

  const load = useCallback(async (p: number, sf: string, tf: string) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(p * PAGE_SIZE) });
      if (sf) qs.set("status", sf);
      if (tf) qs.set("room_type", tf);
      const data = await apiGet<PagedResponse>(`/admin/rooms?${qs}`, token);
      setRooms(data.items);
      setTotal(data.total);
      setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load sessions.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(page, statusFilter, typeFilter); }, [load, page, statusFilter, typeFilter]);

  async function terminate(id: string) {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    if (!confirm("Terminate this session? All participants will be disconnected.")) return;
    setTerminating(id);
    try {
      await apiPost(`/admin/rooms/${id}/terminate`, {}, token);
      void load(page, statusFilter, typeFilter);
      if (selected?.id === id) setSelected(prev => prev ? { ...prev, status: "ended" } : null);
    } catch { setError("Failed to terminate session."); }
    finally { setTerminating(null); }
  }

  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Sessions</h1>
          <div className="subtitle">{total} total · click a row for details & participants</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={() => void load(page, statusFilter, typeFilter)} />
          <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(0); }} className="form-input" style={{ width: "auto" }}>
            <option value="">All statuses</option>
            {["pending", "active", "ended", "error"].map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setPage(0); }} className="form-input" style={{ width: "auto" }}>
            <option value="">All types</option>
            {ROOM_TYPES.map(t => <option key={t} value={t}>{ROOM_TYPE_LABEL[t]}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      <div className="panel">
        <div className="table-wrap">
          {loading && rooms.length === 0 ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : rooms.length === 0 ? (
            <div className="empty-state"><Video size={32} /><p>No sessions found.</p></div>
          ) : (
            <table>
              <thead>
                <tr><th>App</th><th>Type</th><th>Room name</th><th>Status</th><th>Host</th><th>Duration</th><th>Created</th><th></th></tr>
              </thead>
              <tbody>
                {rooms.map(r => (
                  <tr key={r.id} onClick={() => setSelected(r)} style={{ cursor: "pointer" }}>
                    <td style={{ fontWeight: 500 }}>{r.app_name}</td>
                    <td><span className="badge badge-blue">{ROOM_TYPE_LABEL[r.room_type] ?? r.room_type}</span></td>
                    <td className="mono">{r.livekit_room_name}</td>
                    <td>{statusBadge(r.status)}</td>
                    <td className="mono" style={{ maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.host_user_id}</td>
                    <td style={{ color: "var(--text-muted)" }}>{duration(r.started_at, r.ended_at)}</td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>{new Date(r.created_at).toLocaleString()}</td>
                    <td onClick={e => e.stopPropagation()}>
                      {r.status !== "ended" && r.status !== "error" && (
                        <button className="btn btn-danger btn-sm" onClick={() => void terminate(r.id)} disabled={terminating === r.id}>
                          {terminating === r.id ? <span className="spinner" /> : "Terminate"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {pages > 1 && (
        <div className="pagination">
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}><ChevronLeft size={14} /> Prev</button>
          <span className="page-info">Page {page + 1} of {pages}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>Next <ChevronRight size={14} /></button>
        </div>
      )}

      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Session detail"
        subtitle={selected?.livekit_room_name}
        width={540}
      >
        {selected && (
          <>
            <DetailSection title="Identity">
              <DetailRow label="Session ID"      value={selected.id}                    mono copyable={selected.id} />
              <DetailRow label="External room"   value={selected.external_room_id}       mono copyable={selected.external_room_id} />
              <DetailRow label="LiveKit room"    value={selected.livekit_room_name}      mono copyable={selected.livekit_room_name} />
              {selected.idempotency_key && <DetailRow label="Idempotency key" value={selected.idempotency_key} mono copyable={selected.idempotency_key} />}
            </DetailSection>

            <DetailSection title="Configuration">
              <DetailRow label="App"              value={selected.app_name} />
              <DetailRow label="Room type"        value={ROOM_TYPE_LABEL[selected.room_type] ?? selected.room_type} />
              <DetailRow label="Host user"        value={selected.host_user_id} mono copyable={selected.host_user_id} />
              <DetailRow label="Max participants" value={selected.max_participants ?? "Unlimited"} />
            </DetailSection>

            <DetailSection title="Status & timing">
              <DetailRow label="Status"   value={statusBadge(selected.status)} />
              <DetailRow label="Created"  value={new Date(selected.created_at).toLocaleString()} />
              <DetailRow label="Started"  value={selected.started_at ? new Date(selected.started_at).toLocaleString() : "—"} />
              <DetailRow label="Ended"    value={selected.ended_at ? new Date(selected.ended_at).toLocaleString() : "—"} />
              <DetailRow label="Duration" value={duration(selected.started_at, selected.ended_at)} />
            </DetailSection>

            {/* Live participant management */}
            <div style={{ marginBottom: 12 }}>
              <ParticipantList sessionId={selected.id} roomStatus={selected.status} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <Link href={`/rooms/${selected.id}/participants`} className="btn btn-ghost btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Users size={13} /> Full participants page <ExternalLink size={11} />
              </Link>
            </div>

            {selected.status !== "ended" && selected.status !== "error" && (
              <button
                className="btn btn-danger"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => void terminate(selected.id)}
                disabled={terminating === selected.id}
              >
                {terminating === selected.id ? <span className="spinner" /> : "Terminate session"}
              </button>
            )}
          </>
        )}
      </Drawer>
    </div>
  );
}
