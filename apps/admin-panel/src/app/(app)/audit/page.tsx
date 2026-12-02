// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, AlertCircle, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";

type AuditEvent = {
  id: string; actor_type: string; actor_id: string; action: string;
  resource_type: string | null; resource_id: string | null; created_at: string;
};
type PagedResponse = { items: AuditEvent[]; total: number };

const PAGE_SIZE = 20;

function actorBadge(type: string) {
  return (
    <span className={`badge ${type === "admin" ? "badge-blue" : "badge-gray"}`}>{type}</span>
  );
}

export default function AuditPage() {
  const router = useRouter();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [actionFilter, setActionFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p: number, af: string) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null);
    setLoading(true);
    try {
      const qs = `?limit=${PAGE_SIZE}&offset=${p * PAGE_SIZE}${af ? `&action=${encodeURIComponent(af)}` : ""}`;
      const data = await apiGet<PagedResponse>(`/admin/audit${qs}`, token);
      setEvents(data.items);
      setTotal(data.total);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load audit log.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(page, actionFilter); }, [load, page, actionFilter]);

  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Audit log</h1>
          <div className="subtitle">{total} event{total !== 1 ? "s" : ""} recorded</div>
        </div>
        <div style={{ position: "relative" }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", pointerEvents: "none" }} />
          <input
            type="text" placeholder="Filter by action…"
            value={actionFilter}
            onChange={e => { setActionFilter(e.target.value); setPage(0); }}
            className="form-input"
            style={{ paddingLeft: 32, width: 220 }}
          />
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertCircle size={15} style={{ flexShrink: 0 }} /> {error}
        </div>
      )}

      <div className="panel">
        <div className="table-wrap">
          {loading ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : events.length === 0 ? (
            <div className="empty-state">
              <ClipboardList size={32} />
              <p>No audit events found.</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Actor</th>
                  <th>ID</th>
                  <th>Action</th>
                  <th>Resource</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {events.map(e => (
                  <tr key={e.id}>
                    <td>{actorBadge(e.actor_type)}</td>
                    <td className="mono">{e.actor_id.slice(0, 8)}…</td>
                    <td style={{ fontWeight: 500 }}>{e.action}</td>
                    <td className="mono" style={{ color: "var(--text-muted)" }}>
                      {e.resource_type
                        ? `${e.resource_type} · ${(e.resource_id ?? "").slice(0, 8)}…`
                        : "—"}
                    </td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {new Date(e.created_at).toLocaleString()}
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
          <span className="page-info">Page {page + 1} of {pages}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
