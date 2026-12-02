// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Server, AlertCircle, RefreshCw } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";

type MediaNode = {
  node_id: string; node_type: string; region: string;
  host: string | null; last_heartbeat_at: string; healthy: boolean;
};

export default function NodesPage() {
  const router = useRouter();
  const [nodes, setNodes] = useState<MediaNode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function load() {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true);
    setError(null);
    apiGet<{ nodes: MediaNode[] }>("/admin/nodes", token)
      .then(d => setNodes(d.nodes))
      .catch(err => {
        if (err instanceof ApiError && err.status === 401) router.push("/login");
        else setError("Failed to load nodes.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  const healthy = nodes.filter(n => n.healthy).length;
  const stale   = nodes.filter(n => !n.healthy).length;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Media nodes</h1>
          <div className="subtitle">{nodes.length} node{nodes.length !== 1 ? "s" : ""} · {healthy} healthy · {stale} stale</div>
        </div>
        <button className="btn btn-ghost" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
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
          ) : nodes.length === 0 ? (
            <div className="empty-state">
              <Server size={32} />
              <p>No nodes have reported a heartbeat yet.</p>
              <p style={{ fontSize: 12 }}>Nodes send heartbeats to <code>/internal/nodes/heartbeat</code></p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Node ID</th>
                  <th>Type</th>
                  <th>Region</th>
                  <th>Host</th>
                  <th>Last heartbeat</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {nodes.map(n => (
                  <tr key={n.node_id}>
                    <td className="mono">{n.node_id}</td>
                    <td>{n.node_type}</td>
                    <td>{n.region}</td>
                    <td className="mono">{n.host ?? "—"}</td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {new Date(n.last_heartbeat_at).toLocaleString()}
                    </td>
                    <td>
                      <span className={`badge ${n.healthy ? "badge-green" : "badge-red"}`}>
                        {n.healthy ? "healthy" : "stale"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
