// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Video, AppWindow, Webhook, Activity } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";

type Room = {
  id: string; app_name: string; room_type: string;
  livekit_room_name: string; status: string; created_at: string;
};
type PagedResponse<T> = { items: T[]; total: number };

function roomTypeLabel(t: string) {
  const map: Record<string, string> = {
    one_to_one: "1-to-1", group_call: "Group", voice_room: "Voice",
    pk_battle: "PK Battle", broadcast: "Broadcast",
  };
  return map[t] ?? t;
}

function statusBadge(s: string) {
  const cls = s === "active" ? "badge-green" : s === "pending" ? "badge-yellow" : s === "error" ? "badge-red" : "badge-gray";
  return <span className={`badge ${cls}`}>{s}</span>;
}

export default function DashboardPage() {
  const router = useRouter();
  const [activeRooms, setActiveRooms] = useState<number | null>(null);
  const [appsTotal, setAppsTotal] = useState<number | null>(null);
  const [pendingWebhooks, setPendingWebhooks] = useState<number | null>(null);
  const [recentRooms, setRecentRooms] = useState<Room[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }

    async function load() {
      try {
        const [rooms, apps, hooks] = await Promise.all([
          apiGet<PagedResponse<Room>>("/admin/rooms?limit=8&status=active", token!),
          apiGet<PagedResponse<unknown>>("/admin/apps?limit=1", token!),
          apiGet<PagedResponse<unknown>>("/admin/webhooks?limit=1&processed=false", token!),
        ]);
        setActiveRooms(rooms.total);
        setRecentRooms(rooms.items);
        setAppsTotal(apps.total);
        setPendingWebhooks(hooks.total);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) router.push("/login");
        else setError("Failed to load dashboard data.");
      }
    }
    void load();
  }, [router]);

  const stats = [
    { label: "Active sessions", value: activeRooms, icon: <Video size={16} />, color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
    { label: "Registered apps", value: appsTotal, icon: <AppWindow size={16} />, color: "#3fb950", bg: "rgba(63,185,80,0.1)" },
    { label: "Pending webhooks", value: pendingWebhooks, icon: <Webhook size={16} />, color: "#d29922", bg: "rgba(210,153,34,0.1)" },
    { label: "Platform status", value: "Online", icon: <Activity size={16} />, color: "#3fb950", bg: "rgba(63,185,80,0.1)" },
  ];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <div className="subtitle">Real-time overview of your RTC platform</div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="stats-grid">
        {stats.map(s => (
          <div className="stat-card" key={s.label}>
            <div className="stat-card-icon" style={{ background: s.bg, color: s.color }}>
              {s.icon}
            </div>
            <div className="stat-card-label">{s.label}</div>
            <div className="stat-card-value" style={{ color: s.color }}>{s.value ?? "—"}</div>
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2>Recent active sessions</h2>
          <span className="badge badge-blue">{activeRooms ?? "…"} active</span>
        </div>
        {recentRooms.length === 0 ? (
          <div className="empty-state">
            <Video size={32} />
            <p>No active sessions right now.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>App</th>
                  <th>Type</th>
                  <th>Room name</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {recentRooms.map(r => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 500 }}>{r.app_name}</td>
                    <td><span className="badge badge-blue">{roomTypeLabel(r.room_type)}</span></td>
                    <td className="mono">{r.livekit_room_name}</td>
                    <td>{statusBadge(r.status)}</td>
                    <td style={{ color: "var(--text-muted)" }}>
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
