// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";

type AuditEvent = {
  id: string; actor_type: string; actor_id: string; action: string;
  resource_type: string | null; resource_id: string | null;
  metadata: string | null; created_at: string;
};
type PagedResponse = { items: AuditEvent[]; total: number };

const PAGE_SIZE = 20;

const ACTIONS = [
  "login", "logout",
  "create_app", "revoke_app",
  "app.rate_limits.update", "app.rate_limits.reset",
  "terminate_room",
  "participant.role.change",
  "recording.delete",
  "create_admin",
  "app.webhook.create", "app.webhook.update", "app.webhook.delete", "app.webhook.secret_rotated",
];

function actorBadge(type: string) {
  return <span className={`badge ${type === "admin" ? "badge-blue" : "badge-gray"}`}>{type}</span>;
}

function actionBadge(action: string) {
  const isDestructive = action.includes("revoke") || action.includes("terminate") || action.includes("delete");
  const isCreate = action.includes("create");
  const cls = isDestructive ? "badge-red" : isCreate ? "badge-green" : "badge-gray";
  return <span className={`badge ${cls}`}>{action.replace(/_/g, " ")}</span>;
}

export default function AuditPage() {
  const router = useRouter();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [actionFilter, setActionFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt] = useState<Date | null>(null);
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  const load = useCallback(async (p: number, af: string) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(p * PAGE_SIZE) });
      if (af) qs.set("action", af);
      const data = await apiGet<PagedResponse>(`/admin/audit?${qs}`, token);
      setEvents(data.items);
      setTotal(data.total);
      setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load audit log.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(page, actionFilter); }, [load, page, actionFilter]);

  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Audit log</h1>
          <div className="subtitle">{total} entries · click a row for details</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={() => void load(page, actionFilter)} />
          <select value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(0); }} className="form-input" style={{ width: "auto" }}>
            <option value="">All actions</option>
            {ACTIONS.map(a => <option key={a} value={a}>{a.replace(/_/g, " ")}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      <div className="panel">
        <div className="table-wrap">
          {loading && events.length === 0 ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : events.length === 0 ? (
            <div className="empty-state"><ClipboardList size={32} /><p>No audit events found.</p></div>
          ) : (
            <table>
              <thead>
                <tr><th>Actor</th><th>Action</th><th>Resource</th><th>Resource ID</th><th>When</th></tr>
              </thead>
              <tbody>
                {events.map(e => (
                  <tr key={e.id} onClick={() => setSelected(e)} style={{ cursor: "pointer" }}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {actorBadge(e.actor_type)}
                        <span className="mono" style={{ fontSize: 12 }}>{e.actor_id}</span>
                      </div>
                    </td>
                    <td>{actionBadge(e.action)}</td>
                    <td style={{ color: "var(--text-muted)" }}>{e.resource_type ?? "—"}</td>
                    <td className="mono" style={{ color: "var(--text-muted)", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.resource_id ?? "—"}</td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>{new Date(e.created_at).toLocaleString()}</td>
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

      <Drawer open={!!selected} onClose={() => setSelected(null)} title="Audit event" subtitle={selected?.action.replace(/_/g, " ")}>
        {selected && (
          <>
            <DetailSection title="Actor">
              <DetailRow label="Type"     value={actorBadge(selected.actor_type)} />
              <DetailRow label="ID"       value={selected.actor_id} mono copyable={selected.actor_id} />
            </DetailSection>
            <DetailSection title="Action">
              <DetailRow label="Action"       value={actionBadge(selected.action)} />
              <DetailRow label="Resource type" value={selected.resource_type ?? "—"} />
              <DetailRow label="Resource ID"   value={selected.resource_id ?? "—"} mono={!!selected.resource_id} copyable={selected.resource_id ?? undefined} />
              <DetailRow label="When"          value={new Date(selected.created_at).toLocaleString()} />
            </DetailSection>
            {selected.metadata && (() => {
              let parsed: unknown;
              try { parsed = JSON.parse(selected.metadata); } catch { parsed = selected.metadata; }
              return (
                <DetailSection title="Metadata">
                  <pre style={{ background: "var(--surface-raised)", borderRadius: 6, padding: "8px 12px", fontSize: 11, overflowX: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all", margin: 0 }}>
                    {typeof parsed === "string" ? parsed : JSON.stringify(parsed, null, 2)}
                  </pre>
                </DetailSection>
              );
            })()}
            <DetailSection title="Record">
              <DetailRow label="Event ID" value={selected.id} mono copyable={selected.id} />
            </DetailSection>
          </>
        )}
      </Drawer>
    </div>
  );
}
