// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import React, { use, useState, useCallback } from "react";
import {
  ArrowLeft, Plus, Trash2, RefreshCw, RotateCcw, Eye, EyeOff,
  CheckCircle, AlertTriangle, Loader, Webhook, ChevronDown, ChevronUp,
  Copy, Shield, Clock, X,
} from "lucide-react";
import Link from "next/link";
import { apiGet, apiPost, apiPut, apiDelete, ApiError } from "@/lib/api";
import { useLive } from "@/lib/use-live";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";

type Endpoint = {
  id: string; url: string; description: string | null;
  events: string[] | null; status: "active" | "disabled";
  last_success_at: string | null; last_failure_at: string | null;
  last_error: string | null; consecutive_failures: number;
  created_at: string; updated_at: string;
};

type Delivery = {
  id: number; event_type: string; session_id: string | null;
  attempt: number; status_code: number | null; success: boolean;
  error: string | null; duration_ms: number | null; delivered_at: string;
};

function fmt(d: string | null) {
  return d ? new Date(d).toLocaleString() : "—";
}

function EndpointDrawer({
  appId, endpoint, onClose, onRefresh,
}: { appId: string; endpoint: Endpoint; onClose: () => void; onRefresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [deliveries, setDeliveries] = useState<Delivery[] | null>(null);
  const [showDeliveries, setShowDeliveries] = useState(false);

  async function toggleStatus() {
    const next = endpoint.status === "active" ? "disabled" : "active";
    setBusy(true); setMsg(null);
    try {
      await apiPut(`/admin/apps/${appId}/webhooks/${endpoint.id}`, { status: next });
      onRefresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function rotateSecret() {
    if (!confirm("Rotate signing secret? The old secret stops working immediately.")) return;
    setBusy(true); setMsg(null);
    try {
      const r = await apiPost<{ secret: string }>(`/admin/apps/${appId}/webhooks/${endpoint.id}/rotate-secret`, {});
      setNewSecret(r.secret);
      setShowSecret(true);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function deleteEndpoint() {
    if (!confirm(`Delete webhook endpoint?\n${endpoint.url}`)) return;
    setBusy(true); setMsg(null);
    try {
      await apiDelete(`/admin/apps/${appId}/webhooks/${endpoint.id}`);
      onRefresh();
      onClose();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function loadDeliveries() {
    setBusy(true);
    try {
      const r = await apiGet<{ deliveries: Delivery[] }>(`/admin/apps/${appId}/webhooks/${endpoint.id}/deliveries?limit=20`);
      setDeliveries(r.deliveries);
      setShowDeliveries(true);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  const isHealthy = endpoint.consecutive_failures === 0;

  return (
    <Drawer open title="Webhook endpoint" onClose={onClose}>
      <DetailSection title="Endpoint">
        <DetailRow label="URL"         value={endpoint.url} mono />
        <DetailRow label="Description" value={endpoint.description ?? "—"} />
        <DetailRow label="Status"      value={endpoint.status} />
        <DetailRow label="Events"      value={endpoint.events ? endpoint.events.join(", ") : "All events"} />
      </DetailSection>

      <DetailSection title="Health">
        <DetailRow label="Last success"      value={fmt(endpoint.last_success_at)} />
        <DetailRow label="Last failure"      value={fmt(endpoint.last_failure_at)} />
        <DetailRow label="Consec. failures"  value={String(endpoint.consecutive_failures)} />
        {endpoint.last_error && <DetailRow label="Last error" value={endpoint.last_error} />}
      </DetailSection>

      {newSecret && (
        <DetailSection title="New signing secret">
          <div style={{ background: "var(--surface-raised)", borderRadius: 6, padding: "8px 12px", display: "flex", gap: 8, alignItems: "center" }}>
            <code style={{ flex: 1, fontSize: 12, wordBreak: "break-all" }}>
              {showSecret ? newSecret : "••••••••••••••••"}
            </code>
            <button className="btn btn-xs btn-secondary" onClick={() => setShowSecret(v => !v)}>
              {showSecret ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
            <button className="btn btn-xs btn-secondary" onClick={() => void navigator.clipboard.writeText(newSecret)}>
              <Copy size={12} />
            </button>
          </div>
          <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
            Copy now — it won't be shown again.
          </p>
        </DetailSection>
      )}

      {msg && <div className="alert alert-error" style={{ marginTop: 8 }}>{msg}</div>}

      <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <button className="btn btn-secondary" onClick={() => void toggleStatus()} disabled={busy}>
          {endpoint.status === "active" ? "Disable" : "Enable"}
        </button>
        <button className="btn btn-secondary" onClick={() => void rotateSecret()} disabled={busy}>
          <RotateCcw size={13} /> Rotate secret
        </button>
        <button className="btn btn-secondary" onClick={() => { void loadDeliveries(); }} disabled={busy}>
          {busy && !showDeliveries ? <Loader size={13} className="spin" /> : <Clock size={13} />}
          {showDeliveries ? "Reload" : "Recent deliveries"}
          {showDeliveries ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
        <button className="btn btn-danger" onClick={() => void deleteEndpoint()} disabled={busy}>
          <Trash2 size={13} /> Delete
        </button>
      </div>

      {showDeliveries && deliveries !== null && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 8 }}>
            Recent deliveries ({deliveries.length})
          </div>
          {deliveries.length === 0 && (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>No deliveries yet.</p>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {deliveries.map(d => (
              <div key={d.id} style={{
                background: "var(--surface-raised)", borderRadius: 6, padding: "8px 12px",
                display: "flex", gap: 10, alignItems: "flex-start", fontSize: 12,
                borderLeft: `3px solid ${d.success ? "var(--green)" : "var(--red)"}`,
              }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {d.success
                      ? <CheckCircle size={12} color="var(--green)" />
                      : <AlertTriangle size={12} color="var(--red)" />}
                    <strong>{d.event_type}</strong>
                    <span style={{ color: "var(--text-muted)" }}>attempt #{d.attempt}</span>
                    {d.status_code && <span className={`badge ${d.success ? "badge-green" : "badge-red"}`}>{d.status_code}</span>}
                    {d.duration_ms != null && <span style={{ color: "var(--text-muted)" }}>{d.duration_ms}ms</span>}
                  </div>
                  {d.error && <div style={{ color: "var(--red)", marginTop: 2 }}>{d.error}</div>}
                  <div style={{ color: "var(--text-muted)", marginTop: 2 }}>{fmt(d.delivered_at)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Drawer>
  );
}

type CreateForm = { url: string; description: string; events: string };

const OVERLAY: React.CSSProperties = {
  position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)",
  backdropFilter: "blur(2px)", zIndex: 200,
  display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
};
const MODAL: React.CSSProperties = {
  background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 12,
  padding: 24, width: "100%", maxWidth: 480,
  boxShadow: "0 24px 64px rgba(0,0,0,0.5)", zIndex: 201,
};
const FIELD: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 5 };
const LABEL: React.CSSProperties = { fontSize: 13, fontWeight: 500, color: "var(--text)" };
const HINT: React.CSSProperties = { fontSize: 11, color: "var(--text-muted)", lineHeight: 1.5 };

function CreateEndpointModal({
  appId, onClose, onCreated,
}: { appId: string; onClose: () => void; onCreated: (secret: string) => void }) {
  const [form, setForm] = useState<CreateForm>({ url: "", description: "", events: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const events = form.events.trim()
        ? form.events.split(",").map(s => s.trim()).filter(Boolean)
        : null;
      const r = await apiPost<{ secret: string }>(`/admin/apps/${appId}/webhooks`, {
        url: form.url,
        description: form.description || null,
        events,
      });
      onCreated(r.secret);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <div style={OVERLAY} onClick={onClose}>
      <div style={MODAL} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Add webhook endpoint</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} style={{ padding: "2px 6px" }}><X size={16} /></button>
        </div>
        <form onSubmit={e => void submit(e)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={FIELD}>
            <span style={LABEL}>URL <span style={{ color: "var(--red)" }}>*</span></span>
            <input className="form-input" type="url" required placeholder="https://your-backend.example.com/webhook"
              value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} />
          </div>
          <div style={FIELD}>
            <span style={LABEL}>Description</span>
            <input className="form-input" type="text" placeholder="Production backend"
              value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div style={FIELD}>
            <span style={LABEL}>
              Event filter{" "}
              <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>(comma-separated, blank = all)</span>
            </span>
            <input className="form-input" type="text" placeholder="room.started, participant.joined"
              value={form.events} onChange={e => setForm(f => ({ ...f, events: e.target.value }))} />
            <span style={HINT}>
              Available: room.started · room.ended · participant.joined · participant.left ·
              recording.started · recording.updated · recording.ended · track.published · track.unpublished
            </span>
          </div>
          {err && <div className="alert alert-error">{err}</div>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? <Loader size={14} className="spin" /> : <Plus size={14} />}
              Add endpoint
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SecretModal({ secret, onClose }: { secret: string; onClose: () => void }) {
  const [show, setShow] = useState(false);
  return (
    <div style={OVERLAY} onClick={onClose}>
      <div style={MODAL} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
            <Shield size={16} /> Signing secret
          </h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} style={{ padding: "2px 6px" }}><X size={16} /></button>
        </div>
        <div className="alert alert-warning" style={{ marginBottom: 16, fontSize: 13 }}>
          Copy this secret now — it won't be shown again. Use it to verify{" "}
          <code>X-Kliff-Signature</code> on incoming webhook requests.
        </div>
        <div style={{ background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 8, padding: "12px 14px", display: "flex", gap: 8, alignItems: "center" }}>
          <code style={{ flex: 1, fontSize: 13, wordBreak: "break-all", fontFamily: "monospace" }}>
            {show ? secret : "•".repeat(Math.min(secret.length, 48))}
          </code>
          <button className="btn btn-secondary btn-sm" onClick={() => setShow(v => !v)} title={show ? "Hide" : "Show"}>
            {show ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => void navigator.clipboard.writeText(secret)} title="Copy">
            <Copy size={13} />
          </button>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
          <button className="btn btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

export default function AppWebhooksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: appId } = use(params);
  const [selected, setSelected] = useState<Endpoint | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [pendingSecret, setPendingSecret] = useState<string | null>(null);

  const fetcher = useCallback(
    () => apiGet<{ endpoints: Endpoint[] }>(`/admin/apps/${appId}/webhooks`),
    [appId],
  );
  const { data, loading, error, refresh } = useLive<{ endpoints: Endpoint[] }>(fetcher, 300_000);

  const endpoints = data?.endpoints ?? [];

  function handleCreated(secret: string) {
    setShowCreate(false);
    setPendingSecret(secret);
    refresh();
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div style={{ marginBottom: 6 }}>
            <Link href={`/apps/${appId}`} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, color: "var(--text-muted)" }}>
              <ArrowLeft size={13} /> Back to app
            </Link>
          </div>
          <h1 className="page-title">Outbound webhooks</h1>
          <p className="page-subtitle">{endpoints.length} endpoint{endpoints.length !== 1 ? "s" : ""}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-secondary" onClick={refresh} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
          </button>
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={14} /> Add endpoint
          </button>
        </div>
      </div>

      <div className="alert alert-info" style={{ marginBottom: 16, fontSize: 13 }}>
        <Webhook size={14} style={{ flexShrink: 0 }} />
        When a room event occurs, Kliff RTC sends a signed HTTP POST to each active endpoint.
        Verify requests with <code>X-Kliff-Signature: sha256=&lt;hmac&gt;</code> using the endpoint's secret.
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

      {loading && endpoints.length === 0 && (
        <div style={{ textAlign: "center", padding: 48 }}><Loader size={20} className="spin" /></div>
      )}

      {!loading && endpoints.length === 0 && (
        <div className="empty-state">
          <Webhook size={32} />
          <p>No webhook endpoints yet.</p>
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={14} /> Add first endpoint
          </button>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {endpoints.map(ep => (
          <div key={ep.id} className="card" style={{ cursor: "pointer", padding: "14px 16px" }}
               onClick={() => setSelected(ep)}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span className={`badge ${ep.status === "active" ? "badge-green" : "badge-gray"}`}>
                    {ep.status}
                  </span>
                  {ep.consecutive_failures > 0 && (
                    <span className="badge badge-red">
                      <AlertTriangle size={10} /> {ep.consecutive_failures} failures
                    </span>
                  )}
                  {ep.consecutive_failures === 0 && ep.last_success_at && (
                    <span className="badge badge-green">
                      <CheckCircle size={10} /> healthy
                    </span>
                  )}
                </div>
                <div style={{ fontFamily: "monospace", fontSize: 13, wordBreak: "break-all" }}>{ep.url}</div>
                {ep.description && <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{ep.description}</div>}
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                  {ep.events ? ep.events.join(" · ") : "All events"}
                  {ep.last_success_at && <span style={{ marginLeft: 10 }}>Last success: {fmt(ep.last_success_at)}</span>}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <EndpointDrawer
          appId={appId}
          endpoint={selected}
          onClose={() => setSelected(null)}
          onRefresh={refresh}
        />
      )}

      {showCreate && (
        <CreateEndpointModal appId={appId} onClose={() => setShowCreate(false)} onCreated={handleCreated} />
      )}

      {pendingSecret && (
        <SecretModal secret={pendingSecret} onClose={() => setPendingSecret(null)} />
      )}
    </div>
  );
}
