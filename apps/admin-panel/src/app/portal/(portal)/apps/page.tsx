// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { AppWindow, Plus, RefreshCw, Trash2, AlertCircle, X, Copy, CheckCircle } from "lucide-react";

const BASE = process.env.NEXT_PUBLIC_CONTROL_API_URL || "http://localhost:8080";

type App = { id: string; name: string; credential_prefix: string; status: string; created_at: string; sessions_this_month: number; participant_minutes_this_month: number };
type PlanInfo = { max_apps: number | null; plan_display_name: string | null } | null;
type NewCreds = { api_key: string; api_secret: string };

async function portalFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { credentials: "include", ...init });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(body.error?.message ?? "Request failed");
  }
  return res.json() as Promise<T>;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button className="btn btn-ghost btn-sm" onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
      {copied ? <CheckCircle size={13} style={{ color: "var(--green)" }} /> : <Copy size={13} />}
    </button>
  );
}

export default function PortalAppsPage() {
  const [apps, setApps]       = useState<App[]>([]);
  const [plan, setPlan]       = useState<PlanInfo>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  // Create modal
  const [creating, setCreating]   = useState(false);
  const [newName, setNewName]     = useState("");
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [creating_, setCreating_] = useState(false);
  const [newCreds, setNewCreds]   = useState<NewCreds | null>(null);

  // Rotate secret modal
  const [rotating, setRotating]   = useState<App | null>(null);
  const [rotated, setRotated]     = useState<NewCreds | null>(null);
  const [rotateErr, setRotateErr] = useState<string | null>(null);
  const [rotLoading, setRotLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const d = await portalFetch<{ items: App[]; plan: PlanInfo }>("/portal/apps");
      setApps(d.items); setPlan(d.plan);
    } catch { setError("Failed to load apps."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function createApp() {
    if (!newName.trim()) return;
    setCreating_(true); setCreateErr(null);
    try {
      const r = await portalFetch<App & NewCreds>("/portal/apps", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      setNewCreds({ api_key: r.api_key, api_secret: r.api_secret });
      setNewName("");
      await load();
    } catch (err) { setCreateErr((err as Error).message); }
    finally { setCreating_(false); }
  }

  async function rotateSecret(app: App) {
    setRotating(app); setRotated(null); setRotateErr(null);
  }

  async function confirmRotate() {
    if (!rotating) return;
    setRotLoading(true); setRotateErr(null);
    try {
      const r = await portalFetch<NewCreds>(`/portal/apps/${rotating.id}/rotate-secret`, { method: "POST" });
      setRotated(r);
    } catch (err) { setRotateErr((err as Error).message); }
    finally { setRotLoading(false); }
  }

  async function deleteApp(id: string) {
    if (!confirm("Revoke this app? All existing sessions will continue but no new ones can be created.")) return;
    await portalFetch(`/portal/apps/${id}`, { method: "DELETE" }).catch(() => {});
    await load();
  }

  const atLimit = plan?.max_apps != null && apps.length >= plan.max_apps;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10, margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
            <AppWindow size={20} style={{ color: "var(--accent)" }} /> My Apps
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
            Manage your API credentials. {plan?.max_apps != null ? `${apps.length} of ${plan.max_apps} apps used.` : ""}
          </p>
        </div>
        <button className="btn btn-primary" disabled={atLimit} onClick={() => { setCreating(true); setCreateErr(null); setNewCreds(null); }}>
          <Plus size={15} /> New app
        </button>
      </div>

      {atLimit && (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          <AlertCircle size={15} style={{ flexShrink: 0 }} />
          You&apos;ve reached your plan&apos;s app limit ({plan?.max_apps}). Upgrade your plan to create more apps.
        </div>
      )}

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} /> {error}</div>}

      {loading ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 0", gap: 10, color: "var(--text-muted)" }}>
          <span className="spinner" /> Loading…
        </div>
      ) : (
        <div className="panel">
          <div className="panel-header">
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{apps.length} app{apps.length !== 1 ? "s" : ""}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => void load()}><RefreshCw size={14} /></button>
          </div>
          <div className="table-wrap">
            {apps.length === 0 ? (
              <div className="empty-state"><AppWindow size={32} /><p>No apps yet. Create one to get your API credentials.</p></div>
            ) : (
              <table>
                <thead><tr><th>Name</th><th>API key prefix</th><th>Sessions/mo</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {apps.map(a => (
                    <tr key={a.id}>
                      <td style={{ fontWeight: 600 }}>{a.name}</td>
                      <td><span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{a.credential_prefix}…</span></td>
                      <td>{a.sessions_this_month.toLocaleString()}</td>
                      <td><span className={`badge ${a.status === "active" ? "badge-green" : "badge-gray"}`}>{a.status}</span></td>
                      <td>
                        <div style={{ display: "flex", gap: 4 }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => void rotateSecret(a)} title="Rotate API secret">
                            <RefreshCw size={13} />
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => void deleteApp(a.id)} title="Revoke app" style={{ color: "var(--red)" }}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Create app modal */}
      {creating && (
        <div className="modal-backdrop" onClick={() => { if (!newCreds) setCreating(false); }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{newCreds ? "App created" : "New app"}</h2>
              {newCreds && <button className="modal-close" onClick={() => setCreating(false)}><X size={16} /></button>}
            </div>
            <div className="modal-body">
              {newCreds ? (
                <>
                  <div className="alert alert-success" style={{ marginBottom: 16 }}>
                    <CheckCircle size={14} style={{ flexShrink: 0 }} />
                    Save these credentials — the secret will not be shown again.
                  </div>
                  {[["API Key", newCreds.api_key], ["API Secret", newCreds.api_secret]].map(([label, val]) => (
                    <div key={label} className="field">
                      <label>{label}</label>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <input readOnly value={val} className="form-input" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }} />
                        <CopyButton text={val} />
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <div className="field">
                    <label>App name</label>
                    <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="My Mobile App" autoFocus
                      onKeyDown={e => { if (e.key === "Enter") void createApp(); }} />
                  </div>
                  {createErr && <div className="alert alert-error"><AlertCircle size={14} style={{ flexShrink: 0 }} /> {createErr}</div>}
                </>
              )}
            </div>
            <div className="modal-footer">
              {newCreds
                ? <button className="btn btn-primary" onClick={() => setCreating(false)}>Done</button>
                : (<>
                    <button className="btn btn-ghost" onClick={() => setCreating(false)}>Cancel</button>
                    <button className="btn btn-primary" onClick={() => void createApp()} disabled={creating_ || !newName.trim()}>
                      {creating_ ? <><span className="spinner" /> Creating…</> : "Create app"}
                    </button>
                  </>)
              }
            </div>
          </div>
        </div>
      )}

      {/* Rotate secret modal */}
      {rotating && (
        <div className="modal-backdrop" onClick={() => { if (!rotated) { setRotating(null); } }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Rotate API secret</h2>
              <button className="modal-close" onClick={() => setRotating(null)}><X size={16} /></button>
            </div>
            <div className="modal-body">
              {rotated ? (
                <>
                  <div className="alert alert-success" style={{ marginBottom: 16 }}>
                    <CheckCircle size={14} style={{ flexShrink: 0 }} />
                    New credentials generated. Update your integration immediately.
                  </div>
                  {[["API Key", rotated.api_key], ["API Secret", rotated.api_secret]].map(([label, val]) => (
                    <div key={label} className="field">
                      <label>{label}</label>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <input readOnly value={val} className="form-input" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }} />
                        <CopyButton text={val} />
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <p style={{ margin: "0 0 12px", fontSize: 13 }}>
                    Rotating the secret for <strong>{rotating.name}</strong> will immediately invalidate the current key. Any live sessions will continue, but new session requests using the old key will fail.
                  </p>
                  {rotateErr && <div className="alert alert-error"><AlertCircle size={14} style={{ flexShrink: 0 }} /> {rotateErr}</div>}
                </>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setRotating(null)}>Close</button>
              {!rotated && (
                <button className="btn btn-danger" onClick={() => void confirmRotate()} disabled={rotLoading}>
                  {rotLoading ? <><span className="spinner" /> Rotating…</> : "Rotate secret"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
