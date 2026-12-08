// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  AppWindow, Plus, ChevronLeft, ChevronRight,
  AlertCircle, Settings, Activity, Webhook, CreditCard,
} from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api"; // apiPost used by revoke
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import Link from "next/link";

type App = {
  id: string; name: string; credential_prefix: string;
  status: string; created_at: string;
  plan_name: string | null; plan_display_name: string | null;
  max_sessions_per_month: number | null; price_usd_month: string | null;
  sessions_this_month: number; participant_minutes_this_month: number;
};
type PagedResponse = { items: App[]; total: number };
const PAGE_SIZE = 20;

function statusBadge(s: string) {
  const cls = s === "active" ? "badge-green" : s === "suspended" ? "badge-yellow" : "badge-red";
  return <span className={`badge ${cls}`}>{s}</span>;
}

export default function AppsPage() {
  const router = useRouter();
  const [apps, setApps] = useState<App[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(async (p: number) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null); setLoading(true);
    try {
      const data = await apiGet<PagedResponse>(`/admin/apps?limit=${PAGE_SIZE}&offset=${p * PAGE_SIZE}`, token);
      setApps(data.items);
      setTotal(data.total);
      setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load applications.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(page); }, [load, page]);

  async function revoke(id: string, name: string) {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    if (!confirm(`Revoke "${name}"? All tokens will stop working immediately.`)) return;
    setRevoking(id);
    try {
      await apiPost(`/admin/apps/${id}/revoke`, {}, token);
      void load(page);
    } catch { setError("Failed to revoke application."); }
    finally { setRevoking(null); }
  }

  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Applications</h1>
          <div className="subtitle">{total} registered app{total !== 1 ? "s" : ""}</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={() => void load(page)} />
          <Link href="/apps/new" className="btn btn-primary btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Plus size={14} /> New app
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      {/* Apps table */}
      <div className="panel">
        <div className="table-wrap">
          {loading ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : apps.length === 0 ? (
            <div className="empty-state">
              <AppWindow size={32} />
              <p>No applications registered yet.</p>
              <Link href="/apps/new" className="btn btn-primary btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Plus size={13} /> Create first app</Link>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Plan · Usage</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {apps.map(a => (
                  <tr key={a.id}>
                    <td>
                      <Link
                        href={`/apps/${a.id}`}
                        style={{ fontWeight: 600, color: "var(--text)", textDecoration: "none" }}
                      >
                        {a.name}
                      </Link>
                      <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>{a.credential_prefix}…</div>
                    </td>
                    <td style={{ minWidth: 160 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                        <span style={{
                          fontSize: 11, fontWeight: 600, padding: "1px 7px", borderRadius: 999,
                          background: a.plan_name ? "var(--accent-bg, #ede9fe)" : "var(--muted-bg, #f3f4f6)",
                          color: a.plan_name ? "var(--accent, #6d28d9)" : "var(--muted)",
                        }}>
                          {a.plan_display_name ?? "No plan"}
                        </span>
                        {a.price_usd_month && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>${a.price_usd_month}/mo</span>}
                      </div>
                      {a.max_sessions_per_month !== null ? (
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>
                            <span>{a.sessions_this_month.toLocaleString()} / {a.max_sessions_per_month.toLocaleString()} sessions</span>
                            <span>{Math.round((a.sessions_this_month / a.max_sessions_per_month) * 100)}%</span>
                          </div>
                          <div style={{ height: 4, background: "var(--border)", borderRadius: 2, overflow: "hidden" }}>
                            <div style={{
                              height: "100%", borderRadius: 2,
                              width: `${Math.min(100, Math.round((a.sessions_this_month / a.max_sessions_per_month) * 100))}%`,
                              background: (a.sessions_this_month / a.max_sessions_per_month) > 0.9 ? "var(--danger, #ef4444)" : "var(--accent, #6d28d9)",
                            }} />
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{a.sessions_this_month.toLocaleString()} sessions · unlimited</div>
                      )}
                    </td>
                    <td>{statusBadge(a.status)}</td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap", fontSize: 13 }}>
                      {new Date(a.created_at).toLocaleString()}
                    </td>
                    <td style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <Link
                        href={`/apps/${a.id}`}
                        className="btn btn-ghost btn-sm"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <Activity size={12} /> Analytics
                      </Link>
                      <Link
                        href={`/apps/${a.id}/webhooks`}
                        className="btn btn-ghost btn-sm"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <Webhook size={12} /> Webhooks
                      </Link>
                      <Link
                        href={`/apps/${a.id}/edit`}
                        className="btn btn-ghost btn-sm"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <Settings size={12} /> Edit
                      </Link>
                      <Link
                        href={`/subscriptions?app=${a.id}`}
                        className="btn btn-ghost btn-sm"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <CreditCard size={12} /> Plan
                      </Link>
                      {a.status === "active" && (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => void revoke(a.id, a.name)}
                          disabled={revoking === a.id}
                        >
                          {revoking === a.id ? <span className="spinner" /> : "Revoke"}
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
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>
            <ChevronLeft size={14} /> Prev
          </button>
          <span className="page-info">Page {page + 1} of {pages} · {total} apps</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
