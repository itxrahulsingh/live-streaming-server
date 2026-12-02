// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Video, ChevronLeft, ChevronRight, AlertCircle } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";

type Room = {
  id: string; app_name: string; room_type: string;
  livekit_room_name: string; status: string;
  host_user_id: string; created_at: string; ended_at: string | null;
};
type PagedResponse = { items: Room[]; total: number };

const PAGE_SIZE = 20;

function statusBadge(s: string) {
  const cls = s === "active" ? "badge-green" : s === "pending" ? "badge-yellow" : s === "error" ? "badge-red" : "badge-gray";
  return <span className={`badge ${cls}`}>{s}</span>;
}

function roomTypeLabel(t: string) {
  const map: Record<string, string> = {
    one_to_one: "1-to-1", group_call: "Group", voice_room: "Voice",
    pk_battle: "PK Battle", broadcast: "Broadcast",
  };
  return map[t] ?? t;
}

export default function RoomsPage() {
  const router = useRouter();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState("");
  const [terminating, setTerminating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p: number, sf: string) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null);
    setLoading(true);
    try {
      const qs = `?limit=${PAGE_SIZE}&offset=${p * PAGE_SIZE}${sf ? `&status=${sf}` : ""}`;
      const data = await apiGet<PagedResponse>(`/admin/rooms${qs}`, token);
      setRooms(data.items);
      setTotal(data.total);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load sessions.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(page, statusFilter); }, [load, page, statusFilter]);

  async function terminate(id: string) {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    if (!confirm("Terminate this session? All participants will be disconnected.")) return;
    setTerminating(id);
    try {
      await apiPost(`/admin/rooms/${id}/terminate`, {}, token);
      void load(page, statusFilter);
    } catch {
      setError("Failed to terminate session.");
    } finally {
      setTerminating(null);
    }
  }

  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Sessions</h1>
          <div className="subtitle">{total} total session{total !== 1 ? "s" : ""}</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select
            value={statusFilter}
            onChange={e => { setStatusFilter(e.target.value); setPage(0); }}
            className="form-input"
            style={{ width: "auto" }}
          >
            <option value="">All statuses</option>
            {["pending", "active", "ended", "error"].map(s => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          {error}
        </div>
      )}

      <div className="panel">
        <div className="table-wrap">
          {loading ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : rooms.length === 0 ? (
            <div className="empty-state">
              <Video size={32} />
              <p>No sessions found{statusFilter ? ` with status "${statusFilter}"` : ""}.</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>App</th>
                  <th>Type</th>
                  <th>Room name</th>
                  <th>Status</th>
                  <th>Host</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rooms.map(r => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 500 }}>{r.app_name}</td>
                    <td><span className="badge badge-blue">{roomTypeLabel(r.room_type)}</span></td>
                    <td className="mono">{r.livekit_room_name}</td>
                    <td>{statusBadge(r.status)}</td>
                    <td className="mono">{r.host_user_id}</td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td>
                      {r.status !== "ended" && r.status !== "error" && (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => void terminate(r.id)}
                          disabled={terminating === r.id}
                        >
                          {terminating === r.id ? <span className="spinner" /> : "Terminate"}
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
          <span className="page-info">Page {page + 1} of {pages}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
