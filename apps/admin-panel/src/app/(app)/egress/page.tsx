// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useCallback, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Radio, Square, RefreshCw, Plus, X, ChevronLeft, ChevronRight,
  FileVideo, Rss, Video, Download, AlertTriangle, CheckCircle, Loader, Film,
} from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useLive } from "@/lib/use-live";
import LiveIndicator from "@/components/LiveIndicator";
import Link from "next/link";

type EgressJob = {
  id: string; session_id: string; egress_id: string;
  egress_type: "room_composite" | "track_composite" | "track" | "web" | "rtmp_relay";
  status: "starting" | "active" | "ending" | "complete" | "failed" | "aborted";
  layout: string | null; rtmp_destinations: string | null;
  output_type: "file" | "segments" | "stream" | null;
  output_url: string | null; started_by: string; error: string | null;
  started_at: string; ended_at: string | null;
  // joined from sessions + applications
  rtc_room_name: string; app_name: string; room_type: string;
};

type SessionOption = { id: string; rtc_room_name: string; app_name: string; room_type: string };

const ROOM_TYPE_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group", voice_room: "Voice",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};

const STATUS_STYLES: Record<EgressJob["status"], { cls: string; icon: React.ReactNode }> = {
  starting: { cls: "badge-yellow", icon: <Loader size={10} className="spin" /> },
  active:   { cls: "badge-green",  icon: <Radio size={10} /> },
  ending:   { cls: "badge-yellow", icon: <Loader size={10} className="spin" /> },
  complete: { cls: "badge-gray",   icon: <CheckCircle size={10} /> },
  failed:   { cls: "badge-red",    icon: <AlertTriangle size={10} /> },
  aborted:  { cls: "badge-gray",   icon: <Square size={10} /> },
};

const TYPE_ICONS: Record<string, React.ReactNode> = {
  room_composite:  <Video size={14} />,
  track_composite: <FileVideo size={14} />,
  rtmp_relay:      <Rss size={14} />,
  track:           <FileVideo size={14} />,
  web:             <Video size={14} />,
};

function EgressDrawer({ job, onClose, onAction }: { job: EgressJob; onClose: () => void; onAction: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const isRunning = ["starting", "active", "ending"].includes(job.status);

  async function doStop() {
    if (!confirm(`Stop egress job ${job.egress_id}?`)) return;
    setBusy(true); setMsg(null);
    try {
      await apiPost(`/admin/egress/${job.egress_id}/stop`, {}, getToken()!);
      setMsg("Stop signal sent");
      onAction();
    } catch (e: unknown) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  }

  async function doSync() {
    setBusy(true); setMsg(null);
    try {
      await apiPost(`/admin/egress/${job.egress_id}/sync`, {}, getToken()!);
      setMsg("Status synced");
      onAction();
    } catch (e: unknown) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  }

  const st = STATUS_STYLES[job.status];
  const dests = (() => { try { return JSON.parse(job.rtmp_destinations ?? "null") as string[] | null; } catch { return null; } })();

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer" onClick={e => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
              {TYPE_ICONS[job.egress_type]}
              <h2 style={{ margin: 0 }}>{job.egress_type.replace("_", " ")}</h2>
            </div>
            <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>{job.egress_id}</div>
          </div>
          <button className="btn btn-ghost" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="drawer-body">
          {msg && <div className="alert alert-info" style={{ marginBottom: 12 }}>{msg}</div>}

          <div className="detail-grid">
            <span className="detail-label">Status</span>
            <span><span className={`badge ${st.cls}`} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>{st.icon}{job.status}</span></span>
            <span className="detail-label">Room</span>
            <span className="mono" style={{ fontSize: 12 }}>{(job as unknown as Record<string,string>)["rtc_room_name"] ?? job.session_id}</span>
            <span className="detail-label">App</span>
            <span>{job.app_name} <span className="badge badge-gray">{ROOM_TYPE_LABEL[job.room_type] ?? job.room_type}</span></span>
            <span className="detail-label">Layout</span>
            <span>{job.layout || "—"}</span>
            <span className="detail-label">Output</span>
            <span>
              {job.output_type ? <span className="badge badge-blue">{job.output_type}</span> : "—"}
            </span>
            {job.output_url && <>
              <span className="detail-label">URL</span>
              <span className="mono" style={{ fontSize: 11, wordBreak: "break-all" }}>{job.output_url}</span>
            </>}
            <span className="detail-label">Started by</span>
            <span className="mono" style={{ fontSize: 12 }}>{job.started_by}</span>
            <span className="detail-label">Started at</span>
            <span>{new Date(job.started_at).toLocaleString()}</span>
            {job.ended_at && <>
              <span className="detail-label">Ended at</span>
              <span>{new Date(job.ended_at).toLocaleString()}</span>
            </>}
            {job.error && <>
              <span className="detail-label">Error</span>
              <span style={{ color: "var(--red)" }}>{job.error}</span>
            </>}
          </div>

          {/* RTMP destinations */}
          {dests && dests.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>RTMP destinations</div>
              {dests.map((url, i) => (
                <div key={i} className="mono" style={{ fontSize: 11, background: "var(--bg)", borderRadius: 6, padding: "6px 10px", marginBottom: 6, wordBreak: "break-all" }}>
                  {url}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 24, flexWrap: "wrap" }}>
            <button className="btn btn-secondary" onClick={doSync} disabled={busy}>
              <RefreshCw size={14} /> Sync status
            </button>
            {isRunning && (
              <button className="btn btn-danger" onClick={doStop} disabled={busy}>
                <Square size={14} /> Stop egress
              </button>
            )}
            {job.output_url && (
              <a href={job.output_url} target="_blank" rel="noreferrer" className="btn btn-secondary">
                <Download size={14} /> Open output
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type StorageStatus = { configured: boolean; type: string; bucket?: string; region?: string; endpoint?: string | null; force_path_style?: boolean; message?: string };

function StartEgressModal({ sessions, onClose, onStarted }: {
  sessions: SessionOption[]; onClose: () => void; onStarted: () => void;
}) {
  const [sessionId, setSessionId] = useState(sessions[0]?.id ?? "");
  const [type, setType] = useState<"room_composite" | "track_composite" | "rtmp_relay">("room_composite");
  const [layout, setLayout] = useState("speaker");
  const [outputMode, setOutputMode] = useState<"file" | "rtmp" | "both" | "srs">("srs");
  const [filename, setFilename] = useState("recordings/{room_name}/{time}.mp4");
  const [rtmpUrl, setRtmpUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [storage, setStorage] = useState<StorageStatus | null>(null);

  useEffect(() => {
    apiGet<StorageStatus>("/admin/egress/storage", getToken()!).then(setStorage).catch(() => {});
  }, []);

  async function doStart() {
    if (!sessionId) { setErr("Select a session"); return; }
    if ((outputMode === "file" || outputMode === "both") && !storage?.configured) {
      setErr("Storage not configured — set STORAGE_TYPE in server environment before recording to file."); return;
    }
    setBusy(true); setErr(null);
    try {
      const body: Record<string, unknown> = { type, layout };
      if (outputMode === "file" || outputMode === "both") body.record_to_file = { filename };
      if (outputMode === "rtmp" || outputMode === "both") {
        if (!rtmpUrl) { setErr("Enter an RTMP URL"); setBusy(false); return; }
        body.rtmp_destinations = [{ url: rtmpUrl }];
      }
      if (outputMode === "srs") body.push_to_srs = true;
      await apiPost(`/admin/rooms/${sessionId}/egress/start`, body, getToken()!);
      onStarted();
      onClose();
    } catch (e: unknown) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
        <div className="drawer-header">
          <h2>Start egress job</h2>
          <button className="btn btn-ghost" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="drawer-body">
          {err && <div className="alert alert-error" style={{ marginBottom: 12 }}>{err}</div>}

          {/* Storage status banner */}
          {storage && (
            <div className={`alert ${storage.configured ? "alert-info" : "alert-warning"}`} style={{ marginBottom: 14, fontSize: 12 }}>
              {storage.configured
                ? <>Storage: <strong>{storage.type.toUpperCase()}</strong> — bucket <code style={{ fontFamily: "var(--font-mono)" }}>{storage.bucket}</code>{storage.endpoint ? ` · ${storage.endpoint}` : ""}</>
                : <>No storage configured — file recording disabled. Set <code style={{ fontFamily: "var(--font-mono)" }}>STORAGE_TYPE</code> + credentials in server environment.</>
              }
            </div>
          )}

          <div className="form-group">
            <label className="form-label">Session</label>
            <select value={sessionId} onChange={e => setSessionId(e.target.value)} className="form-input">
              {sessions.map(s => <option key={s.id} value={s.id}>{s.app_name} — {s.id.slice(0, 8)}</option>)}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Egress type</label>
            <select value={type} onChange={e => setType(e.target.value as typeof type)} className="form-input">
              <option value="room_composite">Room composite — record full mixed room</option>
              <option value="track_composite">Track composite — mix specific tracks</option>
              <option value="rtmp_relay">RTMP relay — push live (no recording)</option>
            </select>
          </div>

          {type !== "rtmp_relay" && (
            <div className="form-group">
              <label className="form-label">Layout</label>
              <select value={layout} onChange={e => setLayout(e.target.value)} className="form-input">
                <option value="speaker">Speaker — active speaker prominent</option>
                <option value="grid">Grid — equal tiles</option>
                <option value="mobile">Mobile — portrait layout</option>
                <option value="single-speaker">Single speaker — full screen</option>
              </select>
            </div>
          )}

          <div className="form-group">
            <label className="form-label">Output destination</label>
            <select value={outputMode} onChange={e => setOutputMode(e.target.value as typeof outputMode)} className="form-input">
              <option value="srs">Push to SRS (local HLS/RTMP)</option>
              <option value="file" disabled={!storage?.configured}>Record to configured storage{!storage?.configured ? " (not set up)" : ""}</option>
              <option value="rtmp">Push to external RTMP (YouTube, Twitch, custom…)</option>
              <option value="both" disabled={!storage?.configured}>Record + push to RTMP{!storage?.configured ? " (storage not set up)" : ""}</option>
            </select>
          </div>

          {(outputMode === "file" || outputMode === "both") && (
            <div className="form-group">
              <label className="form-label">Object name / path in bucket</label>
              <input value={filename} onChange={e => setFilename(e.target.value)} className="form-input" placeholder="recordings/{room_name}/{time}.mp4" />
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>Tokens: <code style={{ fontFamily: "var(--font-mono)" }}>{"{room_name}"}</code>, <code style={{ fontFamily: "var(--font-mono)" }}>{"{time}"}</code></div>
            </div>
          )}

          {(outputMode === "rtmp" || outputMode === "both") && (
            <div className="form-group">
              <label className="form-label">RTMP URL (include stream key)</label>
              <input value={rtmpUrl} onChange={e => setRtmpUrl(e.target.value)} className="form-input" placeholder="rtmp://live.twitch.tv/live/STREAM_KEY" />
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
            <button className="btn btn-primary" onClick={doStart} disabled={busy}>
              {busy ? <><span className="spinner" style={{ width: 14, height: 14 }} /> Starting…</> : <><Radio size={14} /> Start egress</>}
            </button>
            <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function EgressPage() {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<string>("active_only");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<EgressJob | null>(null);
  const [showStart, setShowStart] = useState(false);
  const [activeSessions, setActiveSessions] = useState<SessionOption[]>([]);
  const [storageStatus, setStorageStatus] = useState<StorageStatus | null>(null);
  const limit = 20;

  useEffect(() => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    apiGet<{ items: SessionOption[] }>("/admin/rooms?limit=100&status=active", token)
      .then(r => setActiveSessions(r.items))
      .catch(() => {});
    apiGet<StorageStatus>("/admin/egress/storage", token)
      .then(setStorageStatus)
      .catch(() => {});
  }, [router]);

  const fetcher = useCallback(async () => {
    const token = getToken();
    if (!token) throw new ApiError(401, "UNAUTHORIZED", "");
    const qs = new URLSearchParams({ limit: String(limit), offset: String(page * limit) });
    if (statusFilter) qs.set("status", statusFilter);
    return apiGet<{ items: EgressJob[]; total: number }>(`/admin/egress?${qs}`, token);
  }, [page, statusFilter]);

  const { data, error, loading, lastAt, refresh } = useLive(fetcher, 10_000);

  useEffect(() => {
    if (error?.includes("401")) router.push("/login");
  }, [error, router]);

  useEffect(() => { setPage(0); }, [statusFilter]);

  const jobs = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / limit);
  const active = jobs.filter(j => ["starting", "active", "ending"].includes(j.status)).length;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Egress</h1>
          <div className="subtitle">Recording and streaming jobs — refreshes every 10s</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={refresh} />
          <button className="btn btn-primary" onClick={() => setShowStart(true)} disabled={activeSessions.length === 0}>
            <Plus size={14} /> New egress
          </button>
        </div>
      </div>

      {error && !error.includes("401") && <div className="alert alert-error">{error}</div>}

      {/* Storage status banner */}
      {storageStatus && !storageStatus.configured && (
        <div className="alert alert-warning" style={{ marginBottom: 12, gap: 8 }}>
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>Recording storage not configured.</strong> File recording is disabled.
            To enable it, set <code style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>STORAGE_TYPE</code> + credentials
            (S3, Cloudflare R2, Backblaze B2, your own server, or GCS) in the server <code style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>.env</code>.
            SRS/RTMP streaming still works.
          </span>
        </div>
      )}
      {storageStatus?.configured && (
        <div className="alert alert-info" style={{ marginBottom: 12, gap: 8, fontSize: 12 }}>
          <CheckCircle size={14} style={{ flexShrink: 0, color: "var(--green)" }} />
          Storage: <strong>{storageStatus.type.toUpperCase()}</strong>
          {storageStatus.bucket && <> · bucket <code style={{ fontFamily: "var(--font-mono)" }}>{storageStatus.bucket}</code></>}
          {storageStatus.endpoint && <> · {storageStatus.endpoint}</>}
        </div>
      )}

      {activeSessions.length === 0 && !loading && (
        <div className="alert alert-warning" style={{ marginBottom: 12, display: "flex", gap: 8, alignItems: "center" }}>
          <AlertTriangle size={16} /> No active sessions — start a session first to begin recording or streaming.
        </div>
      )}

      {/* Stats */}
      <div className="stats-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", marginBottom: 16 }}>
        {[
          { label: "Active jobs", value: active, color: "#3fb950" },
          { label: "Total (filtered)", value: total, color: "#3b82f6" },
        ].map(c => (
          <div className="stat-card" key={c.label}>
            <div className="stat-card-label">{c.label}</div>
            <div className="stat-card-value" style={{ color: c.color }}>{loading && !data ? "—" : c.value}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-body" style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <label style={{ fontSize: 12, color: "var(--text-muted)" }}>Status</label>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="form-input" style={{ width: "auto" }}>
            <option value="active_only">Active only</option>
            <option value="">All</option>
            <option value="complete">Complete</option>
            <option value="failed">Failed</option>
            <option value="aborted">Aborted</option>
          </select>
        </div>
      </div>

      {/* Jobs table */}
      <div className="panel">
        <div className="panel-header">
          <h2>Jobs</h2>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{total} total</span>
        </div>

        {loading && !data ? (
          <div className="empty-state"><span className="spinner" /></div>
        ) : jobs.length === 0 ? (
          <div className="empty-state">
            <FileVideo size={28} />
            <p>No egress jobs found.</p>
            <button className="btn btn-primary" onClick={() => setShowStart(true)} disabled={activeSessions.length === 0}>
              <Plus size={14} /> Start first egress
            </button>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Room</th>
                    <th>App</th>
                    <th>Status</th>
                    <th>Output</th>
                    <th>Started</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map(j => {
                    const st = STATUS_STYLES[j.status];
                    return (
                      <tr key={j.id} onClick={() => setSelected(j)} style={{ cursor: "pointer" }}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            {TYPE_ICONS[j.egress_type]}
                            <span style={{ fontSize: 12 }}>{j.egress_type.replace("_", " ")}</span>
                          </div>
                        </td>
                        <td className="mono" style={{ fontSize: 12 }}>{j.rtc_room_name}</td>
                        <td>{j.app_name}</td>
                        <td>
                          <span className={`badge ${st.cls}`} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            {st.icon}{j.status}
                          </span>
                        </td>
                        <td>
                          {j.output_type ? <span className="badge badge-blue">{j.output_type}</span> : <span style={{ color: "var(--text-dim)" }}>—</span>}
                        </td>
                        <td style={{ color: "var(--text-muted)", fontSize: 12 }}>
                          {new Date(j.started_at).toLocaleString()}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                            {j.status === "complete" && j.output_type === "file" && (
                              <Link href="/recordings" className="btn btn-ghost btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: 3 }} onClick={e => e.stopPropagation()}>
                                <Film size={12} /> Recording
                              </Link>
                            )}
                            <button className="btn btn-ghost btn-sm" onClick={e => { e.stopPropagation(); setSelected(j); }}>
                              Details
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="pagination">
                <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => p - 1)} disabled={page === 0}>
                  <ChevronLeft size={14} />
                </button>
                <span style={{ fontSize: 13, color: "var(--text-muted)" }}>Page {page + 1} of {totalPages}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages - 1}>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {selected && (
        <EgressDrawer job={selected} onClose={() => setSelected(null)} onAction={refresh} />
      )}
      {showStart && (
        <StartEgressModal sessions={activeSessions} onClose={() => setShowStart(false)} onStarted={refresh} />
      )}
    </div>
  );
}
