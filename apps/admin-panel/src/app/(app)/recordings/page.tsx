// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState, useCallback } from "react";
import {
  FileVideo, Download, Trash2, RefreshCw, ChevronLeft, ChevronRight,
  CheckCircle, AlertTriangle, Loader, Clock, HardDrive,
} from "lucide-react";
import { apiGet, apiPost, apiDelete, ApiError } from "@/lib/api";
import { useLive } from "@/lib/use-live";
import Drawer from "@/components/Drawer";
import { DetailRow, DetailSection } from "@/components/DetailRow";

type Recording = {
  id: string; egress_id: string; session_id: string;
  egress_type: string; layout: string | null;
  output_url: string | null; status: string; error: string | null;
  started_at: string | null; ended_at: string | null;
  rtc_room_name: string; room_type: string;
  external_room_id: string; app_id: string; app_name: string;
  storage_type?: string;
};

type RecordingListResp = { items: Recording[]; total: number; storage_type: string };

const ROOM_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group", voice_room: "Voice",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};

function dur(a: string | null, b: string | null): string {
  if (!a || !b) return "—";
  const s = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000);
  const m = Math.floor(s / 60), sec = s % 60;
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}

function fmt(d: string | null): string {
  if (!d) return "—";
  return new Date(d).toLocaleString();
}

function RecordingDrawer({
  rec, onClose, onDeleted,
}: { rec: Recording; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [dlUrl, setDlUrl] = useState<string | null>(null);
  const [dlExpires, setDlExpires] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function getDownloadUrl() {
    setBusy(true); setMsg(null);
    try {
      const r = await apiPost<{ download_url: string; expires_at: string }>(
        `/admin/recordings/${rec.egress_id}/download-url`,
        { expires_in: 3600 },
      );
      setDlUrl(r.download_url);
      setDlExpires(r.expires_at);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function deleteRecording() {
    if (!confirm(`Delete recording ${rec.egress_id}?\n\nThis removes the file from storage and cannot be undone.`)) return;
    setBusy(true); setMsg(null);
    try {
      await apiDelete(`/admin/recordings/${rec.egress_id}`);
      onDeleted();
      onClose();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <Drawer open title="Recording" onClose={onClose}>
      <DetailSection title="Identifiers">
        <DetailRow label="Egress ID"   value={rec.egress_id} mono />
        <DetailRow label="Session"     value={rec.session_id} mono />
        <DetailRow label="Room"        value={rec.rtc_room_name} mono />
        <DetailRow label="App"         value={rec.app_name} />
        <DetailRow label="Room type"   value={ROOM_LABEL[rec.room_type] ?? rec.room_type} />
      </DetailSection>

      <DetailSection title="Recording">
        <DetailRow label="Type"       value={rec.egress_type.replace(/_/g, " ")} />
        <DetailRow label="Layout"     value={rec.layout ?? "—"} />
        <DetailRow label="Duration"   value={dur(rec.started_at, rec.ended_at)} />
        <DetailRow label="Started"    value={fmt(rec.started_at)} />
        <DetailRow label="Ended"      value={fmt(rec.ended_at)} />
        {rec.error && <DetailRow label="Error" value={rec.error} />}
        {rec.output_url && <DetailRow label="Storage key" value={rec.output_url} mono />}
      </DetailSection>

      {dlUrl && (
        <DetailSection title="Playback">
          <video
            src={dlUrl}
            controls
            style={{
              width: "100%", borderRadius: 8, background: "#000",
              maxHeight: 320, display: "block", marginBottom: 10,
            }}
          />
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <a href={dlUrl} target="_blank" rel="noopener noreferrer"
               className="btn btn-primary" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              <Download size={14} /> Download file
            </a>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Link expires {fmt(dlExpires)}
            </span>
          </div>
        </DetailSection>
      )}

      {msg && <div className="alert alert-error" style={{ marginTop: 8 }}>{msg}</div>}

      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        {!dlUrl && (
          <button className="btn btn-secondary" onClick={() => void getDownloadUrl()} disabled={busy}>
            {busy ? <Loader size={14} className="spin" /> : <Download size={14} />}
            Get download link
          </button>
        )}
        <button className="btn btn-danger" onClick={() => void deleteRecording()} disabled={busy}>
          <Trash2 size={14} /> Delete
        </button>
      </div>
    </Drawer>
  );
}

export default function RecordingsPage() {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Recording | null>(null);
  const LIMIT = 20;

  const fetcher = useCallback(
    () => apiGet<RecordingListResp>(`/admin/recordings?limit=${LIMIT}&offset=${page * LIMIT}`),
    [page],
  );
  const { data, loading, error, refresh } = useLive<RecordingListResp>(fetcher, 30_000);

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const storageType = data?.storage_type ?? "none";
  const pages = Math.max(1, Math.ceil(total / LIMIT));

  function handleDeleted() {
    setSelected(null);
    refresh();
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Recordings</h1>
          <p className="page-subtitle">
            {total} completed file recording{total !== 1 ? "s" : ""}
            {storageType !== "none" && (
              <span className="badge badge-blue" style={{ marginLeft: 8 }}>
                <HardDrive size={10} /> {storageType.toUpperCase()}
              </span>
            )}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button className="btn btn-secondary" onClick={refresh} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {storageType === "none" && (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          No storage backend configured — recordings are saved locally inside the egress container.
          Set <code>STORAGE_TYPE=s3</code> in your environment for cloud storage and download links.
        </div>
      )}

      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Room</th>
              <th>App</th>
              <th>Type</th>
              <th>Duration</th>
              <th>Ended</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && items.length === 0 && (
              <tr><td colSpan={7} style={{ textAlign: "center", padding: 32 }}>
                <Loader size={16} className="spin" />
              </td></tr>
            )}
            {!loading && items.length === 0 && (
              <tr><td colSpan={7} style={{ textAlign: "center", padding: 32, color: "var(--text-muted)" }}>
                No completed recordings
              </td></tr>
            )}
            {items.map(rec => (
              <tr key={rec.egress_id} style={{ cursor: "pointer" }} onClick={() => setSelected(rec)}>
                <td>
                  <code style={{ fontSize: 12 }}>{rec.rtc_room_name}</code>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{ROOM_LABEL[rec.room_type] ?? rec.room_type}</div>
                </td>
                <td>{rec.app_name}</td>
                <td>
                  <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <FileVideo size={13} />
                    {rec.egress_type.replace(/_/g, " ")}
                  </span>
                </td>
                <td>
                  <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <Clock size={12} /> {dur(rec.started_at, rec.ended_at)}
                  </span>
                </td>
                <td style={{ fontSize: 12, color: "var(--text-muted)" }}>{fmt(rec.ended_at)}</td>
                <td>
                  {rec.status === "complete"
                    ? <span className="badge badge-green"><CheckCircle size={10} /> Complete</span>
                    : <span className="badge badge-red"><AlertTriangle size={10} /> {rec.status}</span>}
                </td>
                <td onClick={e => e.stopPropagation()}>
                  <button className="btn btn-xs btn-secondary" onClick={() => setSelected(rec)}>
                    <Download size={12} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="pagination">
          <button className="btn btn-secondary btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>
            <ChevronLeft size={14} />
          </button>
          <span style={{ fontSize: 13 }}>Page {page + 1} of {pages}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {selected && (
        <RecordingDrawer rec={selected} onClose={() => setSelected(null)} onDeleted={handleDeleted} />
      )}
    </div>
  );
}
