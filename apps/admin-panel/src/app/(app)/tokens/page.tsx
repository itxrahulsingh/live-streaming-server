// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState } from "react";
import { KeyRound, Copy, Check, AlertCircle, Trash2 } from "lucide-react";
import { DetailRow, DetailSection } from "@/components/DetailRow";

type DecodedJwt = {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  raw: { header: string; payload: string; signature: string };
  expired: boolean;
  expiresAt: Date | null;
};

function b64decode(str: string): string {
  const pad = str.length % 4;
  const padded = pad ? str + "=".repeat(4 - pad) : str;
  try {
    return atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  } catch { return ""; }
}

function decodeJwt(token: string): DecodedJwt | null {
  const parts = token.trim().split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(b64decode(parts[0])) as Record<string, unknown>;
    const payload = JSON.parse(b64decode(parts[1])) as Record<string, unknown>;
    const exp = typeof payload["exp"] === "number" ? new Date(payload["exp"] * 1000) : null;
    return {
      header, payload,
      raw: { header: parts[0], payload: parts[1], signature: parts[2] },
      expired: exp ? exp < new Date() : false,
      expiresAt: exp,
    };
  } catch { return null; }
}

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre style={{
      margin: 0, padding: "12px 14px", background: "var(--bg)",
      borderRadius: 6, border: "1px solid var(--border)",
      fontSize: 12, lineHeight: 1.6, overflowX: "auto",
      fontFamily: "var(--font-mono)", color: "var(--text)",
    }}>
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function LiveKitGrants({ video }: { video: Record<string, unknown> }) {
  const rows: { label: string; value: unknown }[] = [
    { label: "Room",           value: video["room"] },
    { label: "Room join",      value: String(video["roomJoin"] ?? false) },
    { label: "Room create",    value: String(video["roomCreate"] ?? false) },
    { label: "Room list",      value: String(video["roomList"] ?? false) },
    { label: "Room record",    value: String(video["roomRecord"] ?? false) },
    { label: "Room admin",     value: String(video["roomAdmin"] ?? false) },
    { label: "Can publish",    value: String(video["canPublish"] ?? true) },
    { label: "Can subscribe",  value: String(video["canSubscribe"] ?? true) },
    { label: "Can pub data",   value: String(video["canPublishData"] ?? true) },
    { label: "Hidden",         value: String(video["hidden"] ?? false) },
    { label: "Recorder",       value: String(video["recorder"] ?? false) },
  ].filter(r => r.value !== "undefined");

  return (
    <div>
      {rows.map(r => (
        <DetailRow key={r.label} label={r.label} value={String(r.value)} />
      ))}
    </div>
  );
}

export default function TokensPage() {
  const [input, setInput] = useState("");
  const [decoded, setDecoded] = useState<DecodedJwt | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [copied, setCopied] = useState(false);

  function decode() {
    if (!input.trim()) return;
    const result = decodeJwt(input);
    if (!result) { setInvalid(true); setDecoded(null); return; }
    setInvalid(false);
    setDecoded(result);
  }

  function clear() {
    setInput("");
    setDecoded(null);
    setInvalid(false);
  }

  function copyRaw(part: string) {
    void navigator.clipboard.writeText(part);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const payload = decoded?.payload ?? {};
  const video = typeof payload["video"] === "object" && payload["video"] ? payload["video"] as Record<string, unknown> : null;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Token decoder</h1>
          <div className="subtitle">Paste a JWT to inspect its claims and LiveKit grants</div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: 24 }}>
        <div className="panel-body">
          <label className="form-label" htmlFor="jwt-input">JWT token</label>
          <textarea
            id="jwt-input"
            className="form-input"
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…"
            value={input}
            onChange={e => { setInput(e.target.value); setInvalid(false); }}
            onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") decode(); }}
            rows={4}
            style={{ fontFamily: "var(--font-mono)", fontSize: 12, resize: "vertical" }}
          />
          {invalid && <div className="alert alert-error" style={{ marginTop: 8 }}><AlertCircle size={14} />Invalid JWT — must have exactly 3 base64url-encoded parts.</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button className="btn btn-primary" onClick={decode} disabled={!input.trim()}>
              <KeyRound size={14} /> Decode
            </button>
            {decoded && (
              <button className="btn btn-ghost btn-sm" onClick={() => copyRaw(input.trim())}>
                {copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy token</>}
              </button>
            )}
            {(decoded || input) && (
              <button className="btn btn-ghost btn-sm" onClick={clear}><Trash2 size={13} /> Clear</button>
            )}
          </div>
        </div>
      </div>

      {decoded && (
        <div style={{ display: "grid", gap: 20 }}>
          {/* Summary strip */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {decoded.expired ? (
              <span className="badge badge-red">Expired</span>
            ) : decoded.expiresAt ? (
              <span className="badge badge-green">Valid · expires {decoded.expiresAt.toLocaleString()}</span>
            ) : (
              <span className="badge badge-gray">No expiry</span>
            )}
            {typeof payload["iss"] === "string" && <span className="badge badge-blue">iss: {payload["iss"]}</span>}
            {typeof payload["sub"] === "string" && <span className="badge badge-blue">sub: {payload["sub"]}</span>}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            <div className="panel">
              <div className="panel-header"><h2>Header</h2></div>
              <div className="panel-body"><JsonBlock value={decoded.header} /></div>
            </div>
            <div className="panel">
              <div className="panel-header"><h2>Payload</h2></div>
              <div className="panel-body"><JsonBlock value={decoded.payload} /></div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header"><h2>Standard claims</h2></div>
            <div className="panel-body">
              <DetailSection title="Claims">
                <DetailRow label="Issuer (iss)"    value={String(payload["iss"] ?? "—")} mono={typeof payload["iss"] === "string"} copyable={typeof payload["iss"] === "string" ? String(payload["iss"]) : undefined} />
                <DetailRow label="Subject (sub)"   value={String(payload["sub"] ?? "—")} mono copyable={typeof payload["sub"] === "string" ? String(payload["sub"]) : undefined} />
                <DetailRow label="Issued at (iat)" value={typeof payload["iat"] === "number" ? new Date(payload["iat"] * 1000).toLocaleString() : "—"} />
                <DetailRow label="Expires (exp)"   value={decoded.expiresAt ? decoded.expiresAt.toLocaleString() : "—"} />
                <DetailRow label="JWT ID (jti)"    value={String(payload["jti"] ?? "—")} mono={typeof payload["jti"] === "string"} />
              </DetailSection>
            </div>
          </div>

          {video && (
            <div className="panel">
              <div className="panel-header"><h2>LiveKit video grants</h2></div>
              <div className="panel-body">
                <DetailSection title="Grants">
                  <LiveKitGrants video={video} />
                </DetailSection>
              </div>
            </div>
          )}

          <div className="panel">
            <div className="panel-header">
              <h2>Raw segments</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => copyRaw([decoded.raw.header, decoded.raw.payload, decoded.raw.signature].join("."))}>
                {copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy token</>}
              </button>
            </div>
            <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {(["header", "payload", "signature"] as const).map(part => (
                <div key={part}>
                  <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-muted)", marginBottom: 4 }}>{part}</div>
                  <div className="code-block" style={{ wordBreak: "break-all", fontSize: 11 }}>{decoded.raw[part]}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
