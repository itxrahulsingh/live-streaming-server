// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CreditCard, AlertCircle, CheckCircle, XCircle, Search,
  ChevronLeft, ChevronRight, TrendingUp, DollarSign, Users,
  Plus, Edit2, X, RefreshCw,
} from "lucide-react";
import { apiGet, apiPost, apiPatch, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";

type Plan = { id: string; name: string; display_name: string; price_usd_month: string; max_sessions_per_month: number | null };
type SubscriptionItem = {
  id: string; app_id: string; app_name: string;
  plan_id: string; plan_name: string; plan_display_name: string; price_usd_month: string;
  status: "active" | "trial" | "past_due" | "cancelled";
  trial_ends_at: string | null; current_period_start: string; current_period_end: string;
  cancelled_at: string | null; notes: string | null; created_at: string;
};
type BillingOverview = {
  year_month: string; mrr: string; active_subscriptions: number;
  plans: { name: string; display_name: string; price_usd_month: string; subscriber_count: number }[];
  top_usage_this_month: { app_name: string; app_id: string; sessions_count: number; participant_minutes: number; recording_minutes: number; overage_amount_usd: string }[];
};
type AppItem = { id: string; name: string; plan_name: string | null; plan_display_name: string | null };

const STATUS_BADGE: Record<string, string> = {
  active:    "badge badge-green",
  trial:     "badge badge-blue",
  past_due:  "badge badge-yellow",
  cancelled: "badge badge-gray",
};

function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_BADGE[status] ?? "badge badge-gray";
  return <span className={cls}>{status.replace("_", " ")}</span>;
}

function fmt(dt: string) {
  return new Date(dt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

// ── Assign Plan Modal ────────────────────────────────────────────────────────
function AssignModal({
  apps, plans, preApp,
  saving, error,
  onClose, onSave,
}: {
  apps: AppItem[];
  plans: Plan[];
  preApp?: string;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (appId: string, planId: string, status: string, notes: string) => void;
}) {
  const [appId, setAppId] = useState(preApp ?? "");
  const [planId, setPlanId] = useState("");
  const [status, setStatus] = useState<"active" | "trial" | "past_due" | "cancelled">("active");
  const [notes, setNotes] = useState("");

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Assign plan to app</h2>
          <button className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="field">
            <label>Application</label>
            <select value={appId} onChange={e => setAppId(e.target.value)}>
              <option value="">— select app —</option>
              {apps.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}{a.plan_display_name ? ` (currently: ${a.plan_display_name})` : " (no plan)"}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Plan</label>
            <select value={planId} onChange={e => setPlanId(e.target.value)}>
              <option value="">— select plan —</option>
              {plans.map(p => (
                <option key={p.id} value={p.id}>
                  {p.display_name} — ${p.price_usd_month}/mo
                  {p.max_sessions_per_month != null ? ` · ${p.max_sessions_per_month.toLocaleString()} sessions` : " · unlimited"}
                </option>
              ))}
            </select>
          </div>
          <div className="field-row">
            <div className="field">
              <label>Status</label>
              <select value={status} onChange={e => setStatus(e.target.value as "active" | "trial")}>
                <option value="active">Active</option>
                <option value="trial">Trial</option>
              </select>
            </div>
            <div className="field">
              <label>Notes (optional)</label>
              <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. upgraded from free" />
            </div>
          </div>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "4px 0 0" }}>
            Any existing active subscription for this app will be cancelled and replaced.
          </p>
          {error && (
            <div className="alert alert-error" style={{ marginTop: 12 }}>
              <AlertCircle size={14} style={{ flexShrink: 0 }} /> {error}
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-primary"
            disabled={saving || !appId || !planId}
            onClick={() => onSave(appId, planId, status, notes)}
          >
            {saving ? <><span className="spinner" /> Saving…</> : "Assign plan"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Edit Subscription Modal ──────────────────────────────────────────────────
function EditModal({
  sub, plans,
  saving, error,
  onClose, onSave,
}: {
  sub: SubscriptionItem;
  plans: Plan[];
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (planId: string, status: string, notes: string) => void;
}) {
  const [planId, setPlanId] = useState(sub.plan_id);
  const [status, setStatus] = useState(sub.status);
  const [notes, setNotes] = useState(sub.notes ?? "");
  const planChanged = planId !== sub.plan_id;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Edit subscription — {sub.app_name}</h2>
          <button className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="field">
            <label>Plan</label>
            <select value={planId} onChange={e => setPlanId(e.target.value)}>
              {plans.map(p => (
                <option key={p.id} value={p.id}>
                  {p.display_name} — ${p.price_usd_month}/mo
                </option>
              ))}
            </select>
          </div>
          <div className="field-row">
            <div className="field">
              <label>Status</label>
              <select value={status} onChange={e => setStatus(e.target.value as "active" | "trial" | "past_due" | "cancelled")}>
                <option value="active">Active</option>
                <option value="trial">Trial</option>
                <option value="past_due">Past due</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="field">
              <label>Notes</label>
              <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional notes…" />
            </div>
          </div>
          {planChanged && (
            <div className="alert alert-info" style={{ marginTop: 4 }}>
              <AlertCircle size={14} style={{ flexShrink: 0 }} />
              Changing plan will cancel the current subscription and create a new one.
            </div>
          )}
          {error && (
            <div className="alert alert-error" style={{ marginTop: 12 }}>
              <AlertCircle size={14} style={{ flexShrink: 0 }} /> {error}
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={saving} onClick={() => onSave(planId, status, notes)}>
            {saving ? <><span className="spinner" /> Saving…</> : "Save changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────
const LIMIT = 20;

export default function SubscriptionsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const preselectedApp = params.get("app") ?? "";

  const [subs, setSubs]           = useState<SubscriptionItem[]>([]);
  const [overview, setOverview]   = useState<BillingOverview | null>(null);
  const [plans, setPlans]         = useState<Plan[]>([]);
  const [apps, setApps]           = useState<AppItem[]>([]);
  const [total, setTotal]         = useState(0);
  const [loading, setLoading]     = useState(true);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [error, setError]         = useState<string | null>(null);

  // Filters
  const [search, setSearch]       = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage]           = useState(0);
  const searchRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modals
  const [assigning, setAssigning]   = useState(false);
  const [editing, setEditing]       = useState<SubscriptionItem | null>(null);
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError]   = useState<string | null>(null);

  const loadSubs = useCallback(async (q: string, status: string, pg: number) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(pg * LIMIT) });
      if (q)      qs.set("q", q);
      if (status) qs.set("status", status);
      const d = await apiGet<{ items: SubscriptionItem[]; total: number }>(`/admin/subscriptions?${qs}`, token);
      setSubs(d.items);
      setTotal(d.total);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load subscriptions.");
    } finally { setLoading(false); }
  }, [router]);

  const loadOverview = useCallback(async () => {
    const token = getToken(); if (!token) return;
    setOverviewLoading(true);
    try {
      const [ov, pl, ap] = await Promise.all([
        apiGet<BillingOverview>("/admin/billing/overview", token),
        apiGet<{ plans: Plan[] }>("/admin/plans", token),
        apiGet<{ items: AppItem[] }>("/admin/apps?limit=200", token),
      ]);
      setOverview(ov); setPlans(pl.plans); setApps(ap.items);
    } catch { /* non-fatal */ }
    finally { setOverviewLoading(false); }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadSubs(search, statusFilter, page);
  }, [loadSubs, page, statusFilter]);

  // Debounce search input — only triggers loadSubs, not on initial render
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) { isFirstRender.current = false; return; }
    if (searchRef.current) clearTimeout(searchRef.current);
    searchRef.current = setTimeout(() => {
      setPage(0);
      void loadSubs(search, statusFilter, 0);
    }, 350);
    return () => { if (searchRef.current) clearTimeout(searchRef.current); };
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-open assign modal when ?app= param is present
  useEffect(() => {
    if (preselectedApp && plans.length > 0) setAssigning(true);
  }, [preselectedApp, plans.length]);

  async function handleAssign(appId: string, planId: string, status: string, notes: string) {
    const token = getToken(); if (!token) return;
    setModalSaving(true); setModalError(null);
    try {
      await apiPost(`/admin/apps/${appId}/subscription`, { plan_id: planId, status, notes: notes || null }, token);
      setAssigning(false);
      await Promise.all([loadOverview(), loadSubs(search, statusFilter, page)]);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to assign plan.");
    } finally { setModalSaving(false); }
  }

  async function handleEdit(planId: string, status: string, notes: string) {
    if (!editing) return;
    const token = getToken(); if (!token) return;
    setModalSaving(true); setModalError(null);
    try {
      if (planId !== editing.plan_id) {
        // Changing plan = cancel + reassign
        await apiPost(`/admin/apps/${editing.app_id}/subscription`, { plan_id: planId, status, notes: notes || null }, token);
      } else {
        await apiPatch(`/admin/apps/${editing.app_id}/subscription`, { status, notes: notes || null }, token);
      }
      setEditing(null);
      await Promise.all([loadOverview(), loadSubs(search, statusFilter, page)]);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to update subscription.");
    } finally { setModalSaving(false); }
  }

  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  return (
    <div className="page">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10, margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
            <CreditCard size={20} style={{ color: "var(--accent)" }} /> Subscriptions
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
            Billing overview and per-app plan management.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => { setAssigning(true); setModalError(null); }}>
          <Plus size={15} /> Assign plan
        </button>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertCircle size={15} style={{ flexShrink: 0 }} /> {error}
        </div>
      )}

      {/* MRR + plan stats */}
      {!overviewLoading && overview && (
        <div className="stats-grid" style={{ marginBottom: 24 }}>
          <div className="stat-card">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <div className="stat-card-icon" style={{ background: "rgba(59,130,246,0.1)" }}>
                <DollarSign size={18} style={{ color: "var(--accent)" }} />
              </div>
            </div>
            <div className="stat-card-label">Monthly Recurring Revenue</div>
            <div className="stat-card-value">${parseFloat(overview.mrr || "0").toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div className="stat-card-change">{overview.active_subscriptions} active subscription{overview.active_subscriptions !== 1 ? "s" : ""}</div>
          </div>
          {overview.plans.map(p => (
            <div className="stat-card" key={p.name}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <div className="stat-card-icon" style={{ background: "rgba(63,185,80,0.1)" }}>
                  <Users size={18} style={{ color: "var(--green)" }} />
                </div>
              </div>
              <div className="stat-card-label">{p.display_name}</div>
              <div className="stat-card-value">{p.subscriber_count}</div>
              <div className="stat-card-change">${p.price_usd_month}/mo per app</div>
            </div>
          ))}
        </div>
      )}

      {/* Top usage */}
      {overview && overview.top_usage_this_month.length > 0 && (
        <div className="panel" style={{ marginBottom: 24 }}>
          <div className="panel-header">
            <h2 style={{ display: "flex", alignItems: "center", gap: 7, margin: 0, fontSize: 14, fontWeight: 600 }}>
              <TrendingUp size={15} style={{ color: "var(--accent)" }} /> Top usage — {overview.year_month}
            </h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>App</th>
                  <th>Sessions</th>
                  <th>Participant min</th>
                  <th>Recording min</th>
                  <th>Overage</th>
                </tr>
              </thead>
              <tbody>
                {overview.top_usage_this_month.map(u => (
                  <tr key={u.app_id}>
                    <td style={{ fontWeight: 500 }}>{u.app_name}</td>
                    <td>{u.sessions_count.toLocaleString()}</td>
                    <td>{u.participant_minutes.toLocaleString()}</td>
                    <td>{u.recording_minutes.toLocaleString()}</td>
                    <td>${parseFloat(u.overage_amount_usd || "0").toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Subscriptions table */}
      <div className="panel">
        <div className="panel-header">
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>All subscriptions</h2>
          <div className="toolbar" style={{ gap: 8 }}>
            <div className="search-box" style={{ maxWidth: 260 }}>
              <Search size={14} />
              <input
                placeholder="Search app or plan…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <select
              className="form-input"
              style={{ width: "auto", padding: "7px 10px", fontSize: 13 }}
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(0); }}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="trial">Trial</option>
              <option value="past_due">Past due</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => { void loadSubs(search, statusFilter, page); void loadOverview(); }}
              title="Refresh"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        <div className="table-wrap">
          {loading ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 0", gap: 10, color: "var(--text-muted)" }}>
              <span className="spinner" /> Loading…
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Application</th>
                  <th>Plan</th>
                  <th>Status</th>
                  <th>Billing period</th>
                  <th>Notes</th>
                  <th>Since</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {subs.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <div className="empty-state">
                        <CreditCard size={32} />
                        <p>{search || statusFilter ? "No subscriptions match your filter." : "No subscriptions yet."}</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  subs.map(s => (
                    <tr key={s.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.app_name}</div>
                        <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>{s.app_id.slice(0, 8)}…</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{s.plan_display_name}</div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>${s.price_usd_month}/mo</div>
                      </td>
                      <td><StatusBadge status={s.status} /></td>
                      <td style={{ fontSize: 12 }}>
                        {fmt(s.current_period_start)} – {fmt(s.current_period_end)}
                        {s.trial_ends_at && (
                          <div style={{ color: "var(--yellow)", marginTop: 2 }}>Trial ends {fmt(s.trial_ends_at)}</div>
                        )}
                        {s.cancelled_at && (
                          <div style={{ color: "var(--text-dim)", marginTop: 2 }}>Cancelled {fmt(s.cancelled_at)}</div>
                        )}
                      </td>
                      <td style={{ fontSize: 12, color: "var(--text-muted)", maxWidth: 160 }}>
                        {s.notes ?? <span style={{ color: "var(--text-dim)" }}>—</span>}
                      </td>
                      <td style={{ fontSize: 12, color: "var(--text-muted)" }}>{fmt(s.created_at)}</td>
                      <td>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setEditing(s); setModalError(null); }}>
                          <Edit2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {total > LIMIT && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 20px", borderTop: "1px solid var(--border)" }}>
            <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
              {total} total · page {page + 1} of {totalPages}
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-ghost btn-sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft size={15} /> Prev
              </button>
              <button className="btn btn-ghost btn-sm" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>
                Next <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Assign plan modal */}
      {assigning && (
        <AssignModal
          apps={apps}
          plans={plans}
          preApp={preselectedApp}
          saving={modalSaving}
          error={modalError}
          onClose={() => setAssigning(false)}
          onSave={(appId, planId, status, notes) => void handleAssign(appId, planId, status, notes)}
        />
      )}

      {/* Edit subscription modal */}
      {editing && (
        <EditModal
          sub={editing}
          plans={plans}
          saving={modalSaving}
          error={modalError}
          onClose={() => setEditing(null)}
          onSave={(planId, status, notes) => void handleEdit(planId, status, notes)}
        />
      )}
    </div>
  );
}
