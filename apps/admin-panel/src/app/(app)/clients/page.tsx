// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  UserCheck, Plus, Mail, AlertCircle, X, CheckCircle,
  Copy, RefreshCw, ChevronLeft, ChevronRight, Search,
  Building2, Calendar, AppWindow, CreditCard, ShieldOff, Shield,
} from "lucide-react";
import { apiGet, apiPost, apiPatch, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";

const PAGE_SIZE = 20;

type Client = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  status: "invited" | "active" | "suspended";
  plan_display_name: string | null;
  app_count: number;
  created_at: string;
  last_login_at: string | null;
};

type ClientDetail = Client & {
  invite_url?: string;
  apps: { id: string; name: string; status: string }[];
  subscription: {
    plan_display_name: string;
    status: string;
    current_period_end: string | null;
    max_apps: number | null;
    max_sessions_per_month: number | null;
  } | null;
};

type PlanOption = { id: string; name: string; display_name: string };
type Stats = { total: number; active: number; invited: number; suspended: number };

function statusBadge(s: string) {
  if (s === "active")    return <span className="badge badge-green">Active</span>;
  if (s === "invited")   return <span className="badge badge-blue">Invited</span>;
  if (s === "suspended") return <span className="badge badge-red">Suspended</span>;
  return <span className="badge badge-gray">{s}</span>;
}

function fmt(d: string) {
  return new Date(d).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
}

function CopyBtn({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="btn btn-ghost btn-sm"
      title="Copy"
      onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
    >
      {copied ? <CheckCircle size={13} style={{ color: "var(--green)" }} /> : <Copy size={13} />}
    </button>
  );
}

export default function ClientsPage() {
  const router = useRouter();

  // List state
  const [clients, setClients]       = useState<Client[]>([]);
  const [total, setTotal]           = useState(0);
  const [stats, setStats]           = useState<Stats | null>(null);
  const [page, setPage]             = useState(0);
  const [q, setQ]                   = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [status, setStatus]         = useState("");
  const [loading, setLoading]       = useState(true);
  const [lastAt, setLastAt]         = useState<Date | null>(null);
  const [listErr, setListErr]       = useState<string | null>(null);

  // Plans (for invite modal)
  const [plans, setPlans] = useState<PlanOption[]>([]);

  // Invite modal
  const [inviting, setInviting]     = useState(false);
  const [invForm, setInvForm]       = useState({ name: "", email: "", company: "", plan_id: "" });
  const [invErr, setInvErr]         = useState<string | null>(null);
  const [invLoading, setInvLoading] = useState(false);
  const [invResult, setInvResult]   = useState<{ invite_url: string; name: string } | null>(null);

  // Detail panel
  const [detail, setDetail]               = useState<ClientDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionErr, setActionErr]         = useState<string | null>(null);
  const [actionBusy, setActionBusy]       = useState(false);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => { setDebouncedQ(q); setPage(0); }, 350);
    return () => clearTimeout(t);
  }, [q]);

  // Reset page on filter change
  useEffect(() => { setPage(0); }, [status]);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true); setListErr(null);
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
      if (debouncedQ) params.set("q", debouncedQ);
      if (status)     params.set("status", status);
      const d = await apiGet<{ items: Client[]; total: number; stats: Stats }>(`/admin/clients?${params}`, token);
      setClients(d.items);
      setTotal(d.total);
      if (d.stats) setStats(d.stats);
      setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setListErr("Failed to load clients.");
    } finally { setLoading(false); }
  }, [router, page, debouncedQ, status]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    apiGet<{ plans: PlanOption[] }>("/admin/plans", token).then(d => setPlans(d.plans)).catch(() => {});
  }, []);

  async function openDetail(id: string) {
    const token = getToken();
    if (!token) return;
    setDetailLoading(true); setDetail(null); setActionErr(null);
    try {
      const d = await apiGet<{ client: Client; apps: ClientDetail["apps"]; subscription: ClientDetail["subscription"]; invite_url?: string }>(`/admin/clients/${id}`, token);
      setDetail({ ...d.client, apps: d.apps, subscription: d.subscription, invite_url: d.invite_url });
    } catch {}
    finally { setDetailLoading(false); }
  }

  async function sendInvite() {
    const token = getToken();
    if (!token) return;
    setInvLoading(true); setInvErr(null);
    try {
      const r = await apiPost<{ invite_url: string; name: string }>("/admin/clients", {
        name: invForm.name.trim(),
        email: invForm.email.trim(),
        ...(invForm.company.trim() ? { company: invForm.company.trim() } : {}),
        ...(invForm.plan_id ? { plan_id: invForm.plan_id } : {}),
      }, token);
      setInvResult(r);
      void load();
    } catch (err) {
      setInvErr(err instanceof ApiError ? err.message : "Failed to send invite.");
    } finally { setInvLoading(false); }
  }

  async function resendInvite(id: string) {
    const token = getToken();
    if (!token) return;
    setActionBusy(true); setActionErr(null);
    try {
      const r = await apiPost<{ invite_url: string }>(`/admin/clients/${id}/resend-invite`, {}, token);
      if (detail?.id === id) setDetail(d => d ? { ...d, invite_url: r.invite_url } : d);
    } catch (err) {
      setActionErr(err instanceof ApiError ? err.message : "Failed to resend invite.");
    } finally { setActionBusy(false); }
  }

  async function changeStatus(id: string, newStatus: string) {
    const token = getToken();
    if (!token) return;
    setActionBusy(true); setActionErr(null);
    try {
      await apiPatch(`/admin/clients/${id}`, { status: newStatus }, token);
      setDetail(d => d ? { ...d, status: newStatus as Client["status"] } : d);
      void load();
    } catch (err) {
      setActionErr(err instanceof ApiError ? err.message : "Failed to update status.");
    } finally { setActionBusy(false); }
  }

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1>Clients</h1>
          <div className="subtitle">Manage client accounts, invites, and subscriptions</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={() => void load()} />
          <button
            className="btn btn-primary btn-sm"
            onClick={() => { setInviting(true); setInvErr(null); setInvResult(null); setInvForm({ name: "", email: "", company: "", plan_id: "" }); }}
          >
            <Plus size={14} /> Invite client
          </button>
        </div>
      </div>

      {/* Stats grid */}
      {stats && (
        <div className="stats-grid" style={{ marginBottom: 24 }}>
          {[
            { label: "Total clients",  value: stats.total,     icon: UserCheck,  color: "var(--accent)",      bg: "rgba(59,130,246,0.1)" },
            { label: "Active",         value: stats.active,    icon: Shield,     color: "var(--green)",       bg: "rgba(63,185,80,0.1)" },
            { label: "Pending invite", value: stats.invited,   icon: Mail,       color: "var(--yellow)",      bg: "rgba(210,153,34,0.1)" },
            { label: "Suspended",      value: stats.suspended, icon: ShieldOff,  color: "var(--text-muted)",  bg: "rgba(100,100,100,0.1)" },
          ].map(s => (
            <div key={s.label} className="stat-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div className="stat-card-icon" style={{ background: s.bg }}>
                  <s.icon size={18} style={{ color: s.color }} />
                </div>
              </div>
              <div className="stat-card-label">{s.label}</div>
              <div className="stat-card-value">{s.value}</div>
            </div>
          ))}
        </div>
      )}

      {listErr && (
        <div className="alert alert-error" style={{ marginBottom: 16 }}>
          <AlertCircle size={15} style={{ flexShrink: 0 }} /> {listErr}
        </div>
      )}

      {/* Table */}
      <div className="panel">
        <div className="panel-header">
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>
            {loading ? "Loading…" : `${total} client${total !== 1 ? "s" : ""}`}
          </h2>
          <div className="toolbar" style={{ gap: 8 }}>
            <div className="search-box" style={{ maxWidth: 260 }}>
              <Search size={14} />
              <input
                placeholder="Search name, email, company…"
                value={q}
                onChange={e => setQ(e.target.value)}
              />
            </div>
            <select
              className="form-input"
              style={{ width: "auto", padding: "7px 10px", fontSize: 13 }}
              value={status}
              onChange={e => setStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="invited">Pending invite</option>
              <option value="suspended">Suspended</option>
            </select>
            <button className="btn btn-ghost btn-sm" onClick={() => void load()} title="Refresh">
              <RefreshCw size={14} />
            </button>
          </div>
        </div>
        <div className="table-wrap">
          {loading && clients.length === 0 ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 0", gap: 10, color: "var(--text-muted)" }}>
              <span className="spinner" /> Loading…
            </div>
          ) : clients.length === 0 ? (
            <div className="empty-state">
              <UserCheck size={36} />
              <p>No clients found{debouncedQ || status ? " matching your filters" : ""}.</p>
              {!debouncedQ && !status && (
                <button className="btn btn-primary btn-sm" onClick={() => setInviting(true)}>
                  <Plus size={14} /> Invite your first client
                </button>
              )}
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Plan</th>
                  <th>Apps</th>
                  <th>Status</th>
                  <th>Last login</th>
                  <th>Invited</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {clients.map(c => (
                  <tr
                    key={c.id}
                    style={{ cursor: "pointer" }}
                    onClick={() => void openDetail(c.id)}
                  >
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{c.name}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}>{c.email}</div>
                      {c.company && <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1 }}>{c.company}</div>}
                    </td>
                    <td>
                      {c.plan_display_name
                        ? <span style={{ fontSize: 13 }}>{c.plan_display_name}</span>
                        : <span style={{ fontSize: 12, color: "var(--text-muted)" }}>No plan</span>}
                    </td>
                    <td>
                      <span style={{ fontSize: 13 }}>{c.app_count}</span>
                    </td>
                    <td>{statusBadge(c.status)}</td>
                    <td style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {c.last_login_at ? fmt(c.last_login_at) : <span style={{ color: "var(--text-dim)" }}>Never</span>}
                    </td>
                    <td style={{ fontSize: 12, color: "var(--text-muted)" }}>{fmt(c.created_at)}</td>
                    <td onClick={e => e.stopPropagation()}>
                      {c.status === "invited" && (
                        <button
                          className="btn btn-ghost btn-sm"
                          title="Resend invite"
                          onClick={() => void resendInvite(c.id)}
                        >
                          <Mail size={13} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 20px", borderTop: "1px solid var(--border)" }}>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total}
            </span>
            <div style={{ display: "flex", gap: 4 }}>
              <button className="btn btn-ghost btn-sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft size={15} />
              </button>
              <span style={{ fontSize: 13, padding: "0 8px", lineHeight: "30px", color: "var(--text-muted)" }}>
                {page + 1} / {totalPages}
              </span>
              <button className="btn btn-ghost btn-sm" disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}>
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Invite Modal ─────────────────────────────────────────────────── */}
      {inviting && (
        <div className="modal-backdrop" onClick={() => { if (!invResult) setInviting(false); }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{invResult ? "Invite sent" : "Invite new client"}</h2>
              <button className="modal-close" onClick={() => setInviting(false)}><X size={16} /></button>
            </div>
            <div className="modal-body">
              {invResult ? (
                <>
                  <div className="alert alert-success" style={{ marginBottom: 20 }}>
                    <CheckCircle size={15} style={{ flexShrink: 0 }} />
                    <span><strong>{invResult.name}</strong> has been invited. Share the link below to let them set their password.</span>
                  </div>
                  <div className="field">
                    <label>Invite link</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input readOnly value={invResult.invite_url} style={{ fontFamily: "var(--font-mono)", fontSize: 12 }} />
                      <CopyBtn text={invResult.invite_url} />
                    </div>
                    <span className="field-hint">Link expires in 7 days. You can resend a new one anytime from the client list.</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="field-row">
                    <div className="field">
                      <label>Full name <span style={{ color: "var(--red)" }}>*</span></label>
                      <input
                        value={invForm.name}
                        onChange={e => setInvForm(f => ({ ...f, name: e.target.value }))}
                        placeholder="Jane Smith"
                        autoFocus
                      />
                    </div>
                    <div className="field">
                      <label>Email address <span style={{ color: "var(--red)" }}>*</span></label>
                      <input
                        type="email"
                        value={invForm.email}
                        onChange={e => setInvForm(f => ({ ...f, email: e.target.value }))}
                        placeholder="jane@company.com"
                      />
                    </div>
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label>Company</label>
                      <input
                        value={invForm.company}
                        onChange={e => setInvForm(f => ({ ...f, company: e.target.value }))}
                        placeholder="Acme Corp"
                      />
                    </div>
                    <div className="field">
                      <label>Assign plan</label>
                      <select value={invForm.plan_id} onChange={e => setInvForm(f => ({ ...f, plan_id: e.target.value }))}>
                        <option value="">No plan yet</option>
                        {plans.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}
                      </select>
                      <span className="field-hint">You can assign or change a plan anytime later.</span>
                    </div>
                  </div>
                  {invErr && (
                    <div className="alert alert-error">
                      <AlertCircle size={14} style={{ flexShrink: 0 }} /> {invErr}
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="modal-footer">
              {invResult ? (
                <button className="btn btn-primary" onClick={() => setInviting(false)}>Done</button>
              ) : (
                <>
                  <button className="btn btn-ghost" onClick={() => setInviting(false)}>Cancel</button>
                  <button
                    className="btn btn-primary"
                    disabled={invLoading || !invForm.name.trim() || !invForm.email.trim()}
                    onClick={() => void sendInvite()}
                  >
                    {invLoading ? <><span className="spinner" /> Sending…</> : <><Mail size={14} /> Send invite</>}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Detail Side Panel ─────────────────────────────────────────────── */}
      {(detailLoading || detail) && (
        <div
          className="modal-backdrop"
          style={{ alignItems: "flex-start", justifyContent: "flex-end", padding: 0 }}
          onClick={() => { setDetail(null); setActionErr(null); }}
        >
          <div
            className="modal"
            style={{ maxWidth: 480, width: "100%", height: "100vh", maxHeight: "100vh", borderRadius: "12px 0 0 12px", overflowY: "auto", margin: 0 }}
            onClick={e => e.stopPropagation()}
          >
            {detailLoading ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200 }}>
                <span className="spinner" style={{ width: 24, height: 24 }} />
              </div>
            ) : detail && (
              <>
                <div className="modal-header" style={{ position: "sticky", top: 0, background: "var(--bg-panel)", zIndex: 1 }}>
                  <div>
                    <h2 className="modal-title">{detail.name}</h2>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                      {statusBadge(detail.status)}
                      {detail.plan_display_name && (
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{detail.plan_display_name}</span>
                      )}
                    </div>
                  </div>
                  <button className="modal-close" onClick={() => { setDetail(null); setActionErr(null); }}>
                    <X size={16} />
                  </button>
                </div>

                <div className="modal-body" style={{ flex: 1 }}>
                  {/* Contact info */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24 }}>
                    {[
                      { icon: Mail,       label: "Email",      value: detail.email },
                      { icon: Building2,  label: "Company",    value: detail.company ?? "—" },
                      { icon: Calendar,   label: "Joined",     value: fmt(detail.created_at) },
                      { icon: UserCheck,  label: "Last login", value: detail.last_login_at ? fmt(detail.last_login_at) : "Never" },
                    ].map(({ icon: Icon, label, value }) => (
                      <div key={label}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                          <Icon size={12} style={{ color: "var(--text-muted)" }} />
                          <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</span>
                        </div>
                        <div style={{ fontSize: 13 }}>{value}</div>
                      </div>
                    ))}
                  </div>

                  {/* Subscription */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
                      <CreditCard size={12} /> Subscription
                    </div>
                    {detail.subscription ? (
                      <div style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 8, padding: 14 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                          <span style={{ fontWeight: 700, fontSize: 15 }}>{detail.subscription.plan_display_name}</span>
                          <span className={`badge ${detail.subscription.status === "active" ? "badge-green" : "badge-yellow"}`}>{detail.subscription.status}</span>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                          {[
                            ["Apps",           detail.subscription.max_apps],
                            ["Sessions / mo",  detail.subscription.max_sessions_per_month],
                          ].map(([label, val]) => (
                            <div key={String(label)} style={{ fontSize: 12 }}>
                              <span style={{ color: "var(--text-muted)" }}>{label}: </span>
                              <span style={{ fontWeight: 600 }}>{val == null ? "Unlimited" : String(val)}</span>
                            </div>
                          ))}
                        </div>
                        {detail.subscription.current_period_end && (
                          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 8 }}>
                            Renews {fmt(detail.subscription.current_period_end)}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 8, padding: 14, fontSize: 13, color: "var(--text-muted)" }}>
                        No active subscription.
                      </div>
                    )}
                  </div>

                  {/* Apps */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
                      <AppWindow size={12} /> Apps ({detail.apps.length})
                    </div>
                    {detail.apps.length === 0 ? (
                      <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "10px 0" }}>No apps created yet.</div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {detail.apps.map(a => (
                          <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 500 }}>{a.name}</span>
                            <span className={`badge ${a.status === "active" ? "badge-green" : "badge-gray"}`}>{a.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Invite link (if still pending) */}
                  {detail.invite_url && detail.status === "invited" && (
                    <div style={{ marginBottom: 20 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>
                        Invite link
                      </div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <input
                          readOnly
                          value={detail.invite_url}
                          style={{ fontFamily: "var(--font-mono)", fontSize: 11, flex: 1 }}
                        />
                        <CopyBtn text={detail.invite_url} />
                      </div>
                    </div>
                  )}

                  {actionErr && (
                    <div className="alert alert-error" style={{ marginTop: 8 }}>
                      <AlertCircle size={14} style={{ flexShrink: 0 }} /> {actionErr}
                    </div>
                  )}
                </div>

                {/* Actions footer */}
                <div className="modal-footer" style={{ flexWrap: "wrap", gap: 6, position: "sticky", bottom: 0, background: "var(--bg-panel)" }}>
                  {detail.status === "invited" && (
                    <button
                      className="btn btn-ghost btn-sm"
                      disabled={actionBusy}
                      onClick={() => void resendInvite(detail.id)}
                    >
                      <Mail size={13} /> Resend invite
                    </button>
                  )}
                  {detail.status !== "suspended" && (
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ color: "var(--red)" }}
                      disabled={actionBusy}
                      onClick={() => void changeStatus(detail.id, "suspended")}
                    >
                      <ShieldOff size={13} /> Suspend
                    </button>
                  )}
                  {detail.status === "suspended" && (
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ color: "var(--green)" }}
                      disabled={actionBusy}
                      onClick={() => void changeStatus(detail.id, "active")}
                    >
                      <Shield size={13} /> Reactivate
                    </button>
                  )}
                  <button className="btn btn-primary btn-sm" style={{ marginLeft: "auto" }} onClick={() => { setDetail(null); setActionErr(null); }}>
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
