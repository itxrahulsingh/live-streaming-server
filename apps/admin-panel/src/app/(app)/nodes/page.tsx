// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Server, AlertCircle, AlertTriangle, CheckCircle, XCircle, Activity, Clock, Radio, RotateCcw } from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useLive } from "@/lib/use-live";
import LiveIndicator from "@/components/LiveIndicator";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";

type MediaNode = {
  node_id: string; node_type: string; region: string;
  host: string | null; health_url: string | null;
  status: "healthy" | "degraded" | "unreachable" | "unknown";
  consecutive_failures: number;
  last_heartbeat_at: string; last_check_at: string | null; last_check_error: string | null;
  heartbeat_ok: boolean;
  metrics: Record<string, unknown>;
  created_at: string; updated_at: string;
};

type NodeDetail = {
  node: MediaNode;
  history: { checked_at: string; ok: boolean; latency_ms: number | null; error: string | null }[];
  stats: { uptime_pct: number | null; avg_latency_ms: number | null; checks_sampled: number };
};

type NodesResponse = {
  nodes: MediaNode[];
  summary: { total: number; healthy: number; degraded: number; unreachable: number };
};

function statusBadge(status: string) {
  if (status === "healthy")     return <span className="badge badge-green"><CheckCircle size={10} /> healthy</span>;
  if (status === "degraded")    return <span className="badge badge-yellow"><AlertTriangle size={10} /> degraded</span>;
  if (status === "unreachable") return <span className="badge badge-red"><XCircle size={10} /> unreachable</span>;
  return <span className="badge badge-gray">unknown</span>;
}

function sinceTs(ts: string | null) {
  if (!ts) return "—";
  const s = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

function metricVal(metrics: Record<string, unknown>, key: string): string {
  const v = metrics[key];
  if (v == null) return "—";
  if (typeof v === "number") return key.includes("cpu") || key.includes("mem") ? `${v}%` : String(v);
  return String(v);
}

type TurnCredentials = {
  username: string; password: string; ttl: number; expires_at: string;
  uris: string[];
};

type IceCandidate = {
  candidate: string; type: string; protocol: string;
  address: string; port: number; relatedAddress: string | null;
};

type TurnTestResult = {
  status: "idle" | "running" | "pass" | "fail";
  candidates: IceCandidate[];
  relayCount: number;
  hostCount: number;
  srflxCount: number;
  error: string | null;
  durationMs: number | null;
};

export default function NodesPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"nodes" | "turn">("nodes");
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<NodeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // TURN test state
  const [turnCreds, setTurnCreds] = useState<TurnCredentials | null>(null);
  const [turnCredsLoading, setTurnCredsLoading] = useState(false);
  const [turnResult, setTurnResult] = useState<TurnTestResult>({ status: "idle", candidates: [], relayCount: 0, hostCount: 0, srflxCount: 0, error: null, durationMs: null });
  const pcRef = useRef<RTCPeerConnection | null>(null);

  const fetcher = useCallback(async () => {
    const token = getToken();
    if (!token) throw new ApiError(401, "UNAUTHORIZED", "");
    return apiGet<NodesResponse>("/admin/nodes", token);
  }, []);

  const { data, error, loading, lastAt, refresh } = useLive(fetcher, 15_000);

  const nodes = data?.nodes ?? [];
  const summary = data?.summary ?? { total: 0, healthy: 0, degraded: 0, unreachable: 0 };
  const hasAlert = summary.degraded + summary.unreachable > 0;

  if (error?.includes("401")) { router.push("/login"); return null; }

  // Load TURN credentials when TURN tab is first opened
  useEffect(() => {
    if (tab !== "turn" || turnCreds) return;
    void loadTurnCreds();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadTurnCreds() {
    const token = getToken();
    if (!token) return;
    setTurnCredsLoading(true);
    try {
      const c = await apiGet<TurnCredentials>("/admin/nodes/turn-credentials", token);
      setTurnCreds(c);
    } catch (err) {
      setTurnResult(r => ({ ...r, error: err instanceof Error ? err.message : "Failed to load TURN credentials" }));
    } finally { setTurnCredsLoading(false); }
  }

  async function runTurnTest() {
    if (!turnCreds) return;

    // Clean up any previous peer connection
    pcRef.current?.close();
    pcRef.current = null;

    setTurnResult({ status: "running", candidates: [], relayCount: 0, hostCount: 0, srflxCount: 0, error: null, durationMs: null });
    const startMs = Date.now();

    const iceServers: RTCIceServer[] = turnCreds.uris.map(uri => ({
      urls: uri,
      username: turnCreds.username,
      credential: turnCreds.password,
    }));

    const pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: "all" });
    pcRef.current = pc;

    const gathered: IceCandidate[] = [];

    pc.onicecandidate = (evt) => {
      if (!evt.candidate) return; // null = gathering complete (handled by onicegatheringstatechange)
      const c = evt.candidate;
      const parsed: IceCandidate = {
        candidate: c.candidate,
        type: c.type ?? "unknown",
        protocol: c.protocol ?? "unknown",
        address: c.address ?? "?",
        port: c.port ?? 0,
        relatedAddress: c.relatedAddress ?? null,
      };
      gathered.push(parsed);
      setTurnResult(r => ({
        ...r,
        candidates: [...r.candidates, parsed],
        relayCount: r.relayCount + (parsed.type === "relay" ? 1 : 0),
        hostCount:  r.hostCount  + (parsed.type === "host"  ? 1 : 0),
        srflxCount: r.srflxCount + (parsed.type === "srflx" ? 1 : 0),
      }));
    };

    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState !== "complete") return;
      const durationMs = Date.now() - startMs;
      const relay = gathered.filter(c => c.type === "relay").length;
      setTurnResult(r => ({
        ...r,
        status: relay > 0 ? "pass" : "fail",
        durationMs,
        error: relay === 0 ? "No relay candidates gathered — TURN server may be unreachable or credentials incorrect" : null,
      }));
      pc.close();
      pcRef.current = null;
    };

    // Need a data channel or media to trigger ICE
    pc.createDataChannel("turn-test");
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    // Safety timeout — 15s
    setTimeout(() => {
      if (pcRef.current === pc && pc.iceGatheringState !== "complete") {
        const durationMs = Date.now() - startMs;
        const relay = gathered.filter(c => c.type === "relay").length;
        setTurnResult(r => ({
          ...r,
          status: relay > 0 ? "pass" : "fail",
          durationMs,
          error: relay === 0 ? "Timed out waiting for relay candidates (15 s)" : null,
        }));
        pc.close();
        pcRef.current = null;
      }
    }, 15_000);
  }

  async function openNode(nodeId: string) {
    setSelected(nodeId);
    setDetailLoading(true);
    try {
      const token = getToken();
      if (!token) return;
      const d = await apiGet<NodeDetail>(`/admin/nodes/${encodeURIComponent(nodeId)}?history_limit=50`, token);
      setDetail(d);
    } catch { /* non-fatal */ }
    finally { setDetailLoading(false); }
  }

  const historyData = (detail?.history ?? []).slice().reverse().map((h, i) => ({
    i,
    latency: h.ok ? (h.latency_ms ?? 0) : null,
    ok: h.ok ? 1 : 0,
  }));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}><Server size={18} /> Media nodes</h1>
          <div className="subtitle">{summary.total} node{summary.total !== 1 ? "s" : ""} · {summary.healthy} healthy · refreshes every 15s</div>
        </div>
        <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={refresh} />
      </div>

      {/* Tab switcher */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, borderBottom: "1px solid var(--border)" }}>
        {([
          { id: "nodes", label: "Media nodes", icon: <Server size={14} /> },
          { id: "turn",  label: "TURN test",   icon: <Radio size={14} /> },
        ] as const).map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className="btn btn-ghost btn-sm"
            style={{
              borderBottom: tab === t.id ? "2px solid var(--accent)" : "2px solid transparent",
              borderRadius: "6px 6px 0 0",
              color: tab === t.id ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* ── Nodes tab ── */}
      {tab === "nodes" && <>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      {hasAlert && (
        <div className="alert alert-error" style={{ marginBottom: 16 }}>
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            {summary.unreachable > 0 && <strong>{summary.unreachable} unreachable</strong>}
            {summary.unreachable > 0 && summary.degraded > 0 && ", "}
            {summary.degraded > 0 && <strong>{summary.degraded} degraded</strong>}
            {" "}— check node agents and network connectivity.
          </span>
        </div>
      )}

      {/* Summary cards */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        {[
          { label: "Total",       value: summary.total,       color: "#3b82f6", bg: "rgba(59,130,246,0.1)",  icon: <Server size={15} /> },
          { label: "Healthy",     value: summary.healthy,     color: "#3fb950", bg: "rgba(63,185,80,0.1)",   icon: <CheckCircle size={15} /> },
          { label: "Degraded",    value: summary.degraded,    color: "#d29922", bg: "rgba(210,153,34,0.1)",  icon: <AlertTriangle size={15} /> },
          { label: "Unreachable", value: summary.unreachable, color: "#f85149", bg: "rgba(248,81,73,0.1)",   icon: <XCircle size={15} /> },
        ].map(s => (
          <div className="stat-card" key={s.label}>
            <div className="stat-card-icon" style={{ background: s.bg, color: s.color }}>{s.icon}</div>
            <div className="stat-card-label">{s.label}</div>
            <div className="stat-card-value" style={{ color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="table-wrap">
          {loading && nodes.length === 0 ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : nodes.length === 0 ? (
            <div className="empty-state"><Server size={32} /><p>No nodes registered. Nodes appear when they send a heartbeat.</p></div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Node ID</th><th>Type</th><th>Region</th><th>Host</th>
                  <th>Status</th><th>Last heartbeat</th><th>Last probe</th><th>Failures</th>
                </tr>
              </thead>
              <tbody>
                {nodes.map(n => (
                  <tr key={n.node_id} style={{ cursor: "pointer" }} onClick={() => void openNode(n.node_id)}>
                    <td className="mono" style={{ fontWeight: 500 }}>{n.node_id}</td>
                    <td><span className="badge badge-blue">{n.node_type}</span></td>
                    <td style={{ color: "var(--text-muted)" }}>{n.region}</td>
                    <td className="mono" style={{ color: "var(--text-muted)", fontSize: 12 }}>{n.host ?? "—"}</td>
                    <td>{statusBadge(n.status)}</td>
                    <td style={{ color: n.heartbeat_ok ? "var(--text-muted)" : "var(--red)", whiteSpace: "nowrap" }}>
                      {sinceTs(n.last_heartbeat_at)}
                    </td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {sinceTs(n.last_check_at)}
                      {n.last_check_error && <span style={{ marginLeft: 4, color: "var(--red)", fontSize: 11 }}>✕</span>}
                    </td>
                    <td style={{ color: n.consecutive_failures > 0 ? "var(--red)" : "var(--text-muted)" }}>
                      {n.consecutive_failures > 0 ? n.consecutive_failures : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      </>} {/* end nodes tab */}

      {/* ── TURN test tab ── */}
      {tab === "turn" && (
        <div>
          <div className="alert alert-info" style={{ marginBottom: 24 }}>
            <Radio size={15} style={{ flexShrink: 0 }} />
            <span>Tests TURN relay connectivity directly from this browser using WebRTC ICE gathering. A <strong style={{ color: "var(--text)" }}>relay</strong> candidate means traffic can traverse strict NAT/firewalls.</span>
          </div>

          {/* Credentials panel */}
          <div className="panel" style={{ marginBottom: 20 }}>
            <div className="panel-header">
              <h2>TURN credentials</h2>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => { setTurnCreds(null); void loadTurnCreds(); }}
                disabled={turnCredsLoading}
              >
                <RotateCcw size={13} style={{ animation: turnCredsLoading ? "spin 1s linear infinite" : undefined }} />
                Refresh
              </button>
            </div>
            <div className="panel-body">
              {turnCredsLoading && <div className="empty-state"><span className="spinner" /></div>}
              {!turnCredsLoading && turnCreds && (
                <table>
                  <tbody>
                    <tr><td style={{ color: "var(--text-muted)", width: 120 }}>Username</td><td className="mono" style={{ fontSize: 12 }}>{turnCreds.username}</td></tr>
                    <tr><td style={{ color: "var(--text-muted)" }}>Expires</td><td style={{ color: "var(--text-muted)", fontSize: 12 }}>{new Date(turnCreds.expires_at).toLocaleString()}</td></tr>
                    {turnCreds.uris.map(uri => (
                      <tr key={uri}><td style={{ color: "var(--text-muted)" }}>Server</td><td className="mono" style={{ fontSize: 12 }}>{uri}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              {!turnCredsLoading && !turnCreds && (
                <div className="alert alert-warning">
                  <AlertCircle size={14} style={{ flexShrink: 0 }} />
                  <span>Could not load credentials — check that <code style={{ fontFamily: "var(--font-mono)" }}>TURN_SECRET</code> is set in your .env.</span>
                </div>
              )}
            </div>
          </div>

          {/* Run test button */}
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 20 }}>
            <button
              className="btn btn-primary"
              onClick={() => void runTurnTest()}
              disabled={!turnCreds || turnResult.status === "running"}
            >
              <Radio size={14} />
              {turnResult.status === "running" ? "Gathering ICE candidates…" : "Run TURN test"}
            </button>
            {turnResult.status !== "idle" && (
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setTurnResult({ status: "idle", candidates: [], relayCount: 0, hostCount: 0, srflxCount: 0, error: null, durationMs: null })}
              >
                Clear
              </button>
            )}
          </div>

          {/* Result banner */}
          {turnResult.status === "running" && (
            <div className="alert alert-info" style={{ marginBottom: 16 }}>
              <span className="spinner" style={{ width: 14, height: 14, flexShrink: 0 }} />
              <span>Gathering ICE candidates… (up to 15 s)</span>
            </div>
          )}
          {turnResult.status === "pass" && (
            <div className="alert alert-info" style={{ marginBottom: 16, background: "rgba(63,185,80,0.08)", borderColor: "var(--green)" }}>
              <CheckCircle size={15} style={{ color: "var(--green)", flexShrink: 0 }} />
              <span style={{ color: "var(--green)" }}>
                <strong>TURN reachable</strong> — {turnResult.relayCount} relay candidate{turnResult.relayCount !== 1 ? "s" : ""} gathered
                {turnResult.durationMs != null && ` in ${turnResult.durationMs} ms`}
              </span>
            </div>
          )}
          {turnResult.status === "fail" && (
            <div className="alert alert-error" style={{ marginBottom: 16 }}>
              <XCircle size={15} style={{ flexShrink: 0 }} />
              <span><strong>TURN unreachable</strong> — {turnResult.error}</span>
            </div>
          )}

          {/* Stat cards */}
          {turnResult.status !== "idle" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 20 }}>
              {[
                { label: "Relay",  value: turnResult.relayCount,  color: turnResult.relayCount > 0 ? "var(--green)" : "var(--text-muted)" },
                { label: "SRFLX",  value: turnResult.srflxCount,  color: "var(--accent)" },
                { label: "Host",   value: turnResult.hostCount,   color: "var(--text-muted)" },
                { label: "Total",  value: turnResult.candidates.length, color: "var(--text)" },
              ].map(s => (
                <div key={s.label} className="panel" style={{ marginBottom: 0, textAlign: "center", padding: "12px 10px" }}>
                  <div style={{ fontSize: 20, fontWeight: 700, color: s.color, fontFamily: "var(--font-mono)" }}>{s.value}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>{s.label}</div>
                </div>
              ))}
            </div>
          )}

          {/* Candidates table */}
          {turnResult.candidates.length > 0 && (
            <div className="panel">
              <div className="panel-header"><h2>ICE candidates gathered</h2></div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Type</th><th>Protocol</th><th>Address</th><th>Port</th><th>Related</th></tr>
                  </thead>
                  <tbody>
                    {turnResult.candidates.map((c, i) => (
                      <tr key={i} style={{ background: c.type === "relay" ? "rgba(63,185,80,0.05)" : undefined }}>
                        <td>
                          <span className={`badge ${c.type === "relay" ? "badge-green" : c.type === "srflx" ? "badge-blue" : "badge-gray"}`}>
                            {c.type}
                          </span>
                        </td>
                        <td className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>{c.protocol}</td>
                        <td className="mono" style={{ fontSize: 12 }}>{c.address}</td>
                        <td className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>{c.port}</td>
                        <td className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>{c.relatedAddress ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Guide */}
          <div className="panel" style={{ marginTop: 20 }}>
            <div className="panel-header"><h2>Reading the results</h2></div>
            <div className="panel-body">
              <table>
                <thead><tr><th>Candidate type</th><th>Meaning</th></tr></thead>
                <tbody>
                  {[
                    ["relay",  "Traffic routes through the TURN server — works behind strict NAT/firewalls. ✓ Required for restricted networks."],
                    ["srflx",  "Server-reflexive — public IP discovered via STUN. Works behind standard NAT, but not restrictive firewalls."],
                    ["host",   "Direct local network address. Only works when both peers are on the same network."],
                  ].map(([type, desc]) => (
                    <tr key={type}>
                      <td><span className={`badge ${type === "relay" ? "badge-green" : type === "srflx" ? "badge-blue" : "badge-gray"}`}>{type}</span></td>
                      <td style={{ color: "var(--text-muted)", fontSize: 13 }}>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Node detail drawer */}
      <Drawer
        open={!!selected}
        onClose={() => { setSelected(null); setDetail(null); }}
        title="Node detail"
        subtitle={selected ?? ""}
        width={520}
      >
        {detailLoading && <div className="empty-state"><span className="spinner" /></div>}
        {detail && !detailLoading && (() => {
          const n = detail.node;
          return (
            <>
              <DetailSection title="Identity">
                <DetailRow label="Node ID"   value={n.node_id}   mono copyable={n.node_id} />
                <DetailRow label="Type"      value={<span className="badge badge-blue">{n.node_type}</span>} />
                <DetailRow label="Region"    value={n.region} />
                <DetailRow label="Host"      value={n.host ?? "—"} mono={!!n.host} />
                <DetailRow label="Health URL" value={n.health_url ?? "auto-detected"} mono={!!n.health_url} />
              </DetailSection>

              <DetailSection title="Health">
                <DetailRow label="Status"      value={statusBadge(n.status)} />
                <DetailRow label="Failures"    value={String(n.consecutive_failures)} />
                <DetailRow label="Uptime"      value={detail.stats.uptime_pct != null ? `${detail.stats.uptime_pct}%` : "—"} />
                <DetailRow label="Avg latency" value={detail.stats.avg_latency_ms != null ? `${detail.stats.avg_latency_ms} ms` : "—"} />
                <DetailRow label="Last probe"  value={n.last_check_at ? new Date(n.last_check_at).toLocaleString() : "—"} />
                {n.last_check_error && <DetailRow label="Last error" value={n.last_check_error} />}
                <DetailRow label="Heartbeat"   value={new Date(n.last_heartbeat_at).toLocaleString()} />
              </DetailSection>

              {/* Metrics from latest heartbeat */}
              {Object.keys(n.metrics).length > 0 && (
                <DetailSection title="Metrics">
                  {Object.entries(n.metrics).map(([k, v]) => (
                    <DetailRow key={k} label={k} value={String(v)} />
                  ))}
                </DetailSection>
              )}

              {/* Latency chart */}
              {historyData.length > 1 && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Probe latency — last {detail.stats.checks_sampled} checks
                  </div>
                  <ResponsiveContainer width="100%" height={120}>
                    <LineChart data={historyData} margin={{ top: 0, right: 4, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="i" hide />
                      <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} unit="ms" />
                      <Tooltip
                        contentStyle={{ background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
                        formatter={(v: unknown) => v == null ? ["timeout", "latency"] : [`${v}ms`, "latency"]}
                      />
                      <Line type="monotone" dataKey="latency" stroke="#3b82f6" strokeWidth={1.5} dot={false} connectNulls={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Recent history */}
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Recent checks
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
                  {detail.history.slice(0, 50).map((h, i) => (
                    <div
                      key={i}
                      title={`${new Date(h.checked_at).toLocaleTimeString()} — ${h.ok ? `${h.latency_ms}ms` : h.error ?? "failed"}`}
                      style={{ width: 10, height: 10, borderRadius: 2, background: h.ok ? "var(--green)" : "var(--red)", flexShrink: 0 }}
                    />
                  ))}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>Each square = one probe · green = ok · red = failed · hover for details</div>
              </div>
            </>
          );
        })()}
      </Drawer>
    </div>
  );
}
