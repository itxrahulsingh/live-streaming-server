// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { RefreshCw } from "lucide-react";

type Props = {
  lastAt: Date | null;
  loading: boolean;
  onRefresh: () => void;
};

function timeAgo(d: Date) {
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 5)  return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ago`;
}

export default function LiveIndicator({ lastAt, loading, onRefresh }: Props) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-muted)" }}>
        <span style={{
          display: "inline-block", width: 7, height: 7, borderRadius: "50%",
          background: "var(--green)",
          boxShadow: "0 0 0 2px rgba(63,185,80,0.25)",
          animation: "livePulse 2s infinite",
        }} />
        <style>{`@keyframes livePulse { 0%,100%{opacity:1} 50%{opacity:0.4} }`}</style>
        {lastAt ? `Updated ${timeAgo(lastAt)}` : "Loading…"}
      </div>
      <button
        onClick={onRefresh}
        className="btn btn-ghost btn-sm"
        disabled={loading}
        title="Refresh now"
      >
        <RefreshCw size={13} style={loading ? { animation: "spin 0.7s linear infinite" } : {}} />
      </button>
    </div>
  );
}
