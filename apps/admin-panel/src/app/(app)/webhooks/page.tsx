// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Webhook, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";

type WebhookEvent = {
  id: string; event_id: string; event_type: string;
  room_name: string | null; processed_at: string | null; created_at: string;
};
type PagedResponse = { items: WebhookEvent[]; total: number };

const PAGE_SIZE = 20;

export default function WebhooksPage() {
  const router = useRouter();
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<"" | "true" | "false">("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p: number, f: string) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null);
    setLoading(true);
    try {
      const qs = `?limit=${PAGE_SIZE}&offset=${p * PAGE_SIZE}${f !== "" ? `&processed=${f}` : ""}`;
      const data = await apiGet<PagedResponse>(`/admin/webhooks${qs}`, token);
      setEvents(data.items);
      setTotal(data.total);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load webhook events.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(page, filter); }, [load, page, filter]);

  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Webhook events</h1>
          <div className="subtitle">{total} event{total !== 1 ? "s" : ""} from LiveKit</div>
        </div>
        <select
          value={filter}
          onChange={e => { setFilter(e.target.value as "" | "true" | "false"); setPage(0); }}
          className="form-input" style={{ width: "auto" }}
        >
          <option value="">All events</option>
          <option value="false">Pending</option>
          <option value="true">Processed</option>
        </select>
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
              <Webhook size={32} />
              <p>No webhook events found.</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Event type</th>
                  <th>Room</th>
                  <th>Status</th>
                  <th>Processed at</th>
                  <th>Received</th>
                </tr>
              </thead>
              <tbody>
                {events.map(e => (
                  <tr key={e.id}>
                    <td><span className="badge badge-blue">{e.event_type}</span></td>
                    <td className="mono">{e.room_name ?? "—"}</td>
                    <td>
                      <span className={`badge ${e.processed_at ? "badge-green" : "badge-yellow"}`}>
                        {e.processed_at ? "processed" : "pending"}
                      </span>
                    </td>
                    <td style={{ color: "var(--text-muted)" }}>
                      {e.processed_at ? new Date(e.processed_at).toLocaleString() : "—"}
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
