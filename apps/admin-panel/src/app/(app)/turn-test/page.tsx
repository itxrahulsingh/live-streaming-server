// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState } from "react";
import {
  Wifi, WifiOff, Loader, CheckCircle, AlertTriangle,
  RefreshCw, Info, Shield, Server,
} from "lucide-react";
import { apiGet } from "@/lib/api";

type TurnCredentials = {
  username: string;
  ttl: number;
  uris: string[];
  ice_servers: RTCIceServer[];
};

type CandidateResult = {
  type: "host" | "srflx" | "relay" | string;
  protocol: string;
  address: string;
  port: number;
  raw: string;
};

type TestResult = {
  status: "idle" | "running" | "done" | "error";
  error?: string;
  candidates: CandidateResult[];
  hasRelay: boolean;
  hasSrflx: boolean;
  ttlRemaining?: number;
};

function parseCandidate(cand: RTCIceCandidate): CandidateResult | null {
  // SDP candidate line: candidate:... <type> <addr> ... typ <host|srflx|relay> ...
  const m = cand.candidate.match(
    /candidate:\S+ \d+ (\w+) \d+ ([\d.:a-f]+) (\d+) typ (\w+)/i,
  );
  if (!m) return null;
  return { protocol: m[1], address: m[2], port: Number(m[3]), type: m[4], raw: cand.candidate };
}

export default function TurnTestPage() {
  const [creds, setCreds] = useState<TurnCredentials | null>(null);
  const [fetchingCreds, setFetchingCreds] = useState(false);
  const [credsError, setCredsError] = useState<string | null>(null);
  const [result, setResult] = useState<TestResult>({ status: "idle", candidates: [], hasRelay: false, hasSrflx: false });

  async function fetchCredentials() {
    setFetchingCreds(true); setCredsError(null);
    try {
      const data = await apiGet<TurnCredentials>("/admin/nodes/turn-credentials");
      setCreds(data);
    } catch (e) {
      setCredsError(e instanceof Error ? e.message : String(e));
    } finally { setFetchingCreds(false); }
  }

  async function runTest() {
    if (!creds) return;
    setResult({ status: "running", candidates: [], hasRelay: false, hasSrflx: false });

    try {
      const pc = new RTCPeerConnection({ iceServers: creds.ice_servers });

      // Need a data channel or media to gather candidates
      pc.createDataChannel("kliff-turn-test");

      const candidates: CandidateResult[] = [];

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          pc.close();
          resolve(); // partial results ok
        }, 12_000);

        pc.onicecandidate = (evt) => {
          if (!evt.candidate) {
            clearTimeout(timer);
            resolve();
            return;
          }
          const parsed = parseCandidate(evt.candidate);
          if (parsed) candidates.push(parsed);
        };

        pc.onicecandidateerror = (evt) => {
          // non-fatal, keep going
          console.warn("ICE candidate error", evt);
        };

        pc.createOffer()
          .then(offer => pc.setLocalDescription(offer))
          .catch(err => { clearTimeout(timer); reject(err as Error); });
      });

      pc.close();

      const hasRelay = candidates.some(c => c.type === "relay");
      const hasSrflx = candidates.some(c => c.type === "srflx");

      setResult({ status: "done", candidates, hasRelay, hasSrflx, ttlRemaining: creds.ttl });
    } catch (e) {
      setResult({ status: "error", error: e instanceof Error ? e.message : String(e), candidates: [], hasRelay: false, hasSrflx: false });
    }
  }

  const candTypeColor = (type: string) => {
    if (type === "relay")  return "#3fb950";
    if (type === "srflx")  return "#3b82f6";
    if (type === "host")   return "#848d97";
    return "#a78bfa";
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}><Shield size={18} /> TURN connectivity test</h1>
          <p className="page-subtitle">Verify that the TURN/STUN server is reachable from this browser</p>
        </div>
      </div>

      <div className="alert alert-info" style={{ marginBottom: 24, fontSize: 13 }}>
        <Info size={14} style={{ flexShrink: 0 }} />
        This test fetches short-lived HMAC credentials from the server, then uses the WebRTC ICE API to gather
        candidates. A <strong>relay</strong> candidate means traffic flows through TURN — required for clients
        behind symmetric NAT. <strong>srflx</strong> means STUN reflexive discovery worked.
      </div>

      {/* Step 1: fetch credentials */}
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-header"><h2><Server size={14} /> Step 1 — Fetch TURN credentials</h2></div>
        <div className="panel-body" style={{ padding: "16px" }}>
          {credsError && (
            <div className="alert alert-error" style={{ marginBottom: 12 }}>{credsError}</div>
          )}
          <button className="btn btn-primary" onClick={() => void fetchCredentials()} disabled={fetchingCreds}>
            {fetchingCreds ? <Loader size={14} className="spin" /> : <RefreshCw size={14} />}
            {creds ? "Re-fetch credentials" : "Fetch credentials"}
          </button>

          {creds && (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <div><span style={{ color: "var(--text-muted)", width: 110, display: "inline-block" }}>Username:</span>
                  <code style={{ fontSize: 12 }}>{creds.username}</code></div>
                <div><span style={{ color: "var(--text-muted)", width: 110, display: "inline-block" }}>TTL:</span>
                  {creds.ttl}s</div>
              </div>
              <div style={{ marginTop: 12 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>ICE servers:</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {creds.uris.map((uri, i) => (
                    <code key={i} style={{ fontSize: 11, background: "var(--surface-raised)", padding: "3px 8px", borderRadius: 4 }}>
                      {uri}
                    </code>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Step 2: run test */}
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-header"><h2><Wifi size={14} /> Step 2 — Gather ICE candidates</h2></div>
        <div className="panel-body" style={{ padding: "16px" }}>
          <button
            className="btn btn-primary"
            onClick={() => void runTest()}
            disabled={!creds || result.status === "running"}
          >
            {result.status === "running"
              ? <><Loader size={14} className="spin" /> Gathering candidates…</>
              : <><Wifi size={14} /> Run connectivity test</>}
          </button>
          {!creds && <span style={{ marginLeft: 12, fontSize: 13, color: "var(--text-muted)" }}>Fetch credentials first.</span>}
          {result.status === "running" && (
            <span style={{ marginLeft: 12, fontSize: 12, color: "var(--text-muted)" }}>
              Waiting for ICE gathering to complete (up to 12 s)…
            </span>
          )}
        </div>
      </div>

      {/* Results */}
      {(result.status === "done" || result.status === "error") && (
        <div className="panel">
          <div className="panel-header"><h2>Results</h2></div>
          <div className="panel-body" style={{ padding: "16px" }}>
            {result.status === "error" ? (
              <div className="alert alert-error"><AlertTriangle size={14} /> {result.error}</div>
            ) : (
              <>
                <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
                  <div style={{
                    display: "flex", alignItems: "center", gap: 8, padding: "10px 16px",
                    borderRadius: 8, background: result.hasRelay ? "rgba(63,185,80,0.12)" : "rgba(239,68,68,0.12)",
                    border: `1px solid ${result.hasRelay ? "rgba(63,185,80,0.3)" : "rgba(239,68,68,0.3)"}`,
                    fontSize: 14, fontWeight: 600,
                    color: result.hasRelay ? "#3fb950" : "#ef4444",
                  }}>
                    {result.hasRelay ? <CheckCircle size={16} /> : <AlertTriangle size={16} />}
                    TURN relay: {result.hasRelay ? "reachable" : "not found"}
                  </div>
                  <div style={{
                    display: "flex", alignItems: "center", gap: 8, padding: "10px 16px",
                    borderRadius: 8, background: result.hasSrflx ? "rgba(59,130,246,0.12)" : "rgba(132,141,151,0.12)",
                    border: `1px solid ${result.hasSrflx ? "rgba(59,130,246,0.3)" : "rgba(132,141,151,0.3)"}`,
                    fontSize: 14, fontWeight: 600,
                    color: result.hasSrflx ? "#3b82f6" : "#848d97",
                  }}>
                    {result.hasSrflx ? <CheckCircle size={16} /> : <WifiOff size={16} />}
                    STUN srflx: {result.hasSrflx ? "reachable" : "not found"}
                  </div>
                </div>

                {result.candidates.length === 0 ? (
                  <div className="alert alert-warning">
                    <AlertTriangle size={14} /> No ICE candidates gathered. The TURN server may be unreachable or ports may be blocked.
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr><th>Type</th><th>Protocol</th><th>Address</th><th>Port</th></tr>
                      </thead>
                      <tbody>
                        {result.candidates.map((c, i) => (
                          <tr key={i}>
                            <td>
                              <span className="badge" style={{
                                background: `${candTypeColor(c.type)}22`,
                                color: candTypeColor(c.type),
                                border: `1px solid ${candTypeColor(c.type)}44`,
                              }}>
                                {c.type}
                              </span>
                            </td>
                            <td style={{ textTransform: "uppercase", fontSize: 12 }}>{c.protocol}</td>
                            <td><code style={{ fontSize: 12 }}>{c.address}</code></td>
                            <td style={{ color: "var(--text-muted)" }}>{c.port}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ marginTop: 12, fontSize: 12, color: "var(--text-muted)" }}>
                  {result.candidates.length} candidate{result.candidates.length !== 1 ? "s" : ""} gathered.
                  {!result.hasRelay && " No relay candidates found — clients behind strict NAT may fail to connect."}
                  {result.hasRelay && " Relay candidates found — TURN is working correctly."}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
