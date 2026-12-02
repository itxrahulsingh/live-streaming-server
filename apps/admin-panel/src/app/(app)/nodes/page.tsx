// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { Server, AlertCircle } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useLive } from "@/lib/use-live";
import LiveIndicator from "@/components/LiveIndicator";

type MediaNode = {
  node_id: string; node_type: string; region: string;
  host: string | null; last_heartbeat_at: string; healthy: boolean;
};

function healthBadge(healthy: boolean) {
  return <span className={`badge ${healthy ? "badge-green" : "badge-red"}`}>{healthy ? "healthy" : "unhealthy"}</span>;
}

function sinceHeartbeat(ts: string) {
  const s = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

export default function NodesPage() {
  const router = useRouter();

  const fetcher = useCallback(async () => {
    const token = getToken();
    if (!token) throw new ApiError(401, "UNAUTHORIZED", "");
    return apiGet<{ nodes: MediaNode[] }>("/admin/nodes", token);
  }, []);

  const { data, error, loading, lastAt, refresh } = useLive(fetcher, 10_000);

  const nodes = data?.nodes ?? [];
  const healthy = nodes.filter(n => n.healthy).length;

  if (error?.includes("401")) { router.push("/login"); return null; }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Media nodes</h1>
          <div className="subtitle">{nodes.length} node{nodes.length !== 1 ? "s" : ""} · {healthy} healthy · refreshes every 10s</div>
        </div>
        <LiveIndicator lastAt={lastAt} loading={loading} onRefresh={refresh} />
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      <div className="panel">
        <div className="table-wrap">
          {loading && nodes.length === 0 ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : nodes.length === 0 ? (
            <div className="empty-state"><Server size={32} /><p>No nodes registered.</p></div>
          ) : (
            <table>
              <thead>
                <tr><th>Node ID</th><th>Type</th><th>Region</th><th>Host</th><th>Last heartbeat</th><th>Health</th></tr>
              </thead>
              <tbody>
                {nodes.map(n => (
                  <tr key={n.node_id}>
                    <td className="mono" style={{ fontWeight: 500 }}>{n.node_id}</td>
                    <td><span className="badge badge-blue">{n.node_type}</span></td>
                    <td style={{ color: "var(--text-muted)" }}>{n.region}</td>
                    <td className="mono" style={{ color: "var(--text-muted)" }}>{n.host ?? "—"}</td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {sinceHeartbeat(n.last_heartbeat_at)}
                      <span style={{ fontSize: 11, marginLeft: 6, color: "var(--text-dim)" }}>
                        ({new Date(n.last_heartbeat_at).toLocaleTimeString()})
                      </span>
                    </td>
                    <td>{healthBadge(n.healthy)}</td>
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
