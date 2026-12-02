// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Webhook, AlertCircle, ChevronLeft, ChevronRight, RefreshCw, RotateCcw } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import LiveIndicator from "@/components/LiveIndicator";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";

type WebhookEvent = {
  id: string;
  event_id: string;
  event_type: string;
  room_name: string | null;
  processed_at: string | null;
  failed_at: string | null;
  retry_count: number;
  last_error: string | null;
  created_at: string;
};
type PagedResponse = { items: WebhookEvent[]; total: number };
type QueueStatus = { processed: number; pending: number; dead_lettered: number; stalled: number; total: number };

const PAGE_SIZE = 20;

function statusBadge(e: WebhookEvent) {
  if (e.failed_at)      return <span className="badge badge-red">dead-lettered</span>;
  if (e.processed_at)   return <span className="badge badge-green">processed</span>;
  if (e.retry_count > 0) return <span className="badge badge-yellow">retrying ({e.retry_count}/5)</span>;
  return <span className="badge badge-yellow">pending</span>;
}

function typeBadge(type: string) {
  const color = type.startsWith("egress") ? "badge-purple" : type.startsWith("room") ? "badge-blue" : type.startsWith("participant") ? "badge-blue" : "badge-gray";
  return <span className={`badge ${color}`}>{type}</span>;
}

export default function WebhooksPage() {
  const router = useRouter();
  const [events, setEvents]           = useState<WebhookEvent[]>([]);
  const [total, setTotal]             = useState(0);
  const [page, setPage]               = useState(0);
  const [filter, setFilter]           = useState<"" | "true" | "false" | "failed">("");
  const [error, setError]             = useState<string | null>(null);
  const [loading, setLoading]         = useState(true);
  const [lastAt, setLastAt]           = useState<Date | null>(null);
  const [selected, setSelected]       = useState<WebhookEvent | null>(null);
  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [requeuing, setRequeuing]     = useState<string | null>(null);

  const load = useCallback(async (p: number, f: string) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(p * PAGE_SIZE) });
      if (f === "true")   qs.set("processed", "true");
      if (f === "false")  qs.set("processed", "false");
      if (f === "failed") qs.set("failed", "true");

      const [data, status] = await Promise.all([
        apiGet<PagedResponse>(`/admin/webhooks?${qs}`, token),
        apiGet<QueueStatus>("/admin/webhooks/queue-status", token).catch(() => null),
      ]);
      setEvents(data.items);
      setTotal(data.total);
      if (status) setQueueStatus(status);
      setLastAt(new Date());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load webhook events.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(page, filter); }, [load, page, filter]);

  const reconcile = async () => {
    const token = getToken();
    if (!token) return;
    setReconciling(true);
    try {
      await apiPost("/admin/webhooks/reconcile", {}, token);
      await load(page, filter);
    } finally { setReconciling(false); }
  };

  const requeue = async (id: string) => {
    const token = getToken();
    if (!token) return;
    setRequeuing(id);
    try {
      await apiPost(`/admin/webhooks/${id}/requeue`, {}, token);
      setSelected(null);
      await load(page, filter);
    } finally { setRequeuing(null); }
  };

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
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => void reconcile()}
            disabled={reconciling}
          >
            <RefreshCw size={13} style={{ animation: reconciling ? "spin 1s linear infinite" : undefined }} />
            {reconciling ? "Reconciling…" : "Reconcile now"}
          </button>
          <select
            value={filter}
            onChange={e => { setFilter(e.target.value as typeof filter); setPage(0); }}
            className="form-input"
            style={{ width: "auto" }}
          >
            <option value="">All</option>
            <option value="true">Processed</option>
            <option value="false">Pending</option>
            <option value="failed">Dead-lettered</option>
          </select>
        </div>
      </div>

      {/* Queue health cards */}
      {queueStatus && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 12, marginBottom: 24 }}>
          {[
            { label: "Processed",     value: queueStatus.processed,     color: "var(--green)" },
            { label: "Pending",       value: queueStatus.pending,       color: "var(--yellow)" },
            { label: "Stalled",       value: queueStatus.stalled,       color: "var(--yellow)" },
            { label: "Dead-lettered", value: queueStatus.dead_lettered, color: "var(--red)" },
            { label: "Total (24 h)",  value: queueStatus.total,         color: "var(--text)" },
          ].map(stat => (
            <div key={stat.label} className="panel" style={{ marginBottom: 0, textAlign: "center", padding: "14px 12px" }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: stat.color, fontFamily: "var(--font-mono)" }}>{stat.value}</div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>{stat.label}</div>
            </div>
          ))}
        </div>
      )}

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      {queueStatus && queueStatus.dead_lettered > 0 && (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          <AlertCircle size={15} style={{ flexShrink: 0 }} />
          <span>
            {queueStatus.dead_lettered} event{queueStatus.dead_lettered !== 1 ? "s" : ""} dead-lettered after 5 failed retries.
            {" "}<button className="btn btn-ghost btn-sm" style={{ display: "inline-flex" }} onClick={() => { setFilter("failed"); setPage(0); }}>View dead-lettered →</button>
          </span>
        </div>
      )}

      <div className="panel">
        <div className="table-wrap">
          {loading && events.length === 0 ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : events.length === 0 ? (
            <div className="empty-state"><Webhook size={32} /><p>No webhook events found.</p></div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Event type</th>
                  <th>Room</th>
                  <th>Status</th>
                  <th>Retries</th>
                  <th>Processed at</th>
                  <th>Received</th>
                </tr>
              </thead>
              <tbody>
                {events.map(e => (
                  <tr key={e.id} onClick={() => setSelected(e)} style={{ cursor: "pointer" }}>
                    <td>{typeBadge(e.event_type)}</td>
                    <td className="mono" style={{ color: "var(--text-muted)" }}>{e.room_name ?? "—"}</td>
                    <td>{statusBadge(e)}</td>
                    <td style={{ color: e.retry_count > 0 ? "var(--yellow)" : "var(--text-dim)", textAlign: "center" }}>
                      {e.retry_count > 0 ? e.retry_count : "—"}
                    </td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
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
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}><ChevronLeft size={14} /> Prev</button>
          <span className="page-info">Page {page + 1} of {pages}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>Next <ChevronRight size={14} /></button>
        </div>
      )}

      <Drawer open={!!selected} onClose={() => setSelected(null)} title="Webhook event" subtitle={selected?.event_type}>
        {selected && (
          <>
            <DetailSection title="Identity">
              <DetailRow label="Record ID" value={selected.id}       mono copyable={selected.id} />
              <DetailRow label="Event ID"  value={selected.event_id} mono copyable={selected.event_id} />
            </DetailSection>
            <DetailSection title="Event">
              <DetailRow label="Type"         value={typeBadge(selected.event_type)} />
              <DetailRow label="Room"         value={selected.room_name ?? "—"} mono={!!selected.room_name} />
              <DetailRow label="Status"       value={statusBadge(selected)} />
              <DetailRow label="Retries"      value={String(selected.retry_count)} />
              <DetailRow label="Processed at" value={selected.processed_at ? new Date(selected.processed_at).toLocaleString() : "—"} />
              <DetailRow label="Received"     value={new Date(selected.created_at).toLocaleString()} />
            </DetailSection>
            {selected.last_error && (
              <DetailSection title="Last error">
                <div style={{
                  fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--red)",
                  background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 6,
                  padding: "10px 12px", whiteSpace: "pre-wrap", wordBreak: "break-word",
                }}>
                  {selected.last_error}
                </div>
              </DetailSection>
            )}
            {selected.failed_at && (
              <div style={{ padding: "16px 0 0" }}>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => void requeue(selected.id)}
                  disabled={requeuing === selected.id}
                  style={{ width: "100%" }}
                >
                  <RotateCcw size={13} />
                  {requeuing === selected.id ? "Re-queuing…" : "Re-queue this event"}
                </button>
                <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--text-muted)", textAlign: "center" }}>
                  Resets retry count to 0 — the reconciler will attempt it again within 2 minutes.
                </p>
              </div>
            )}
          </>
        )}
      </Drawer>
    </div>
  );
}
