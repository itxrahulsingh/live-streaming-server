// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Webhook, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";

type WebhookEvent = {
  id: string; event_id: string; event_type: string;
  room_name: string | null; processed_at: string | null; created_at: string;
};
type PagedResponse = { items: WebhookEvent[]; total: number };

const PAGE_SIZE = 20;

function processedBadge(processed_at: string | null) {
  return processed_at
    ? <span className="badge badge-green">processed</span>
    : <span className="badge badge-yellow">pending</span>;
}

function typeBadge(type: string) {
  const color = type.startsWith("room") ? "badge-blue" : type.startsWith("participant") ? "badge-blue" : "badge-gray";
  return <span className={`badge ${color}`}>{type}</span>;
}

export default function WebhooksPage() {
  const router = useRouter();
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<"" | "true" | "false">("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt] = useState<Date | null>(null);
  const [selected, setSelected] = useState<WebhookEvent | null>(null);

  const load = useCallback(async (p: number, f: string) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(p * PAGE_SIZE) });
      if (f !== "") qs.set("processed", f);
      const data = await apiGet<PagedResponse>(`/admin/webhooks?${qs}`, token);
      setEvents(data.items);
      setTotal(data.total);
      setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load webhook events.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(page, filter); }, [load, page, filter]);

  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Webhook events</h1>
          <div className="subtitle">{total} events · click a row for details</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={() => void load(page, filter)} />
          <select value={filter} onChange={e => { setFilter(e.target.value as "" | "true" | "false"); setPage(0); }} className="form-input" style={{ width: "auto" }}>
            <option value="">All</option>
            <option value="true">Processed</option>
            <option value="false">Pending</option>
          </select>
        </div>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      <div className="panel">
        <div className="table-wrap">
          {loading && events.length === 0 ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : events.length === 0 ? (
            <div className="empty-state"><Webhook size={32} /><p>No webhook events found.</p></div>
          ) : (
            <table>
              <thead>
                <tr><th>Event type</th><th>Room</th><th>Status</th><th>Processed at</th><th>Received</th></tr>
              </thead>
              <tbody>
                {events.map(e => (
                  <tr key={e.id} onClick={() => setSelected(e)} style={{ cursor: "pointer" }}>
                    <td>{typeBadge(e.event_type)}</td>
                    <td className="mono" style={{ color: "var(--text-muted)" }}>{e.room_name ?? "—"}</td>
                    <td>{processedBadge(e.processed_at)}</td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>{e.processed_at ? new Date(e.processed_at).toLocaleString() : "—"}</td>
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

      <Drawer open={!!selected} onClose={() => setSelected(null)} title="Webhook event" subtitle={selected?.event_type}>
        {selected && (
          <>
            <DetailSection title="Identity">
              <DetailRow label="Record ID"  value={selected.id}       mono copyable={selected.id} />
              <DetailRow label="Event ID"   value={selected.event_id} mono copyable={selected.event_id} />
            </DetailSection>
            <DetailSection title="Event">
              <DetailRow label="Type"         value={typeBadge(selected.event_type)} />
              <DetailRow label="Room"         value={selected.room_name ?? "—"} mono={!!selected.room_name} />
              <DetailRow label="Status"       value={processedBadge(selected.processed_at)} />
              <DetailRow label="Processed at" value={selected.processed_at ? new Date(selected.processed_at).toLocaleString() : "—"} />
              <DetailRow label="Received"     value={new Date(selected.created_at).toLocaleString()} />
            </DetailSection>
          </>
        )}
      </Drawer>
    </div>
  );
}
