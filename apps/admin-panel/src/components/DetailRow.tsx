// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

type Props = {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  copyable?: string;
};

export function DetailRow({ label, value, mono, copyable }: Props) {
  const [copied, setCopied] = useState(false);

  function copy() {
    if (!copyable) return;
    void navigator.clipboard.writeText(copyable);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div style={{
      display: "grid", gridTemplateColumns: "140px 1fr",
      gap: "8px 16px", padding: "9px 0",
      borderBottom: "1px solid var(--border)", alignItems: "start",
    }}>
      <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", paddingTop: 1 }}>
        {label}
      </span>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
        <span style={{
          fontSize: 13, wordBreak: "break-all",
          fontFamily: mono ? "var(--font-mono)" : undefined,
          color: "var(--text)",
        }}>
          {value ?? <span style={{ color: "var(--text-dim)" }}>—</span>}
        </span>
        {copyable && (
          <button onClick={copy} style={{
            background: "none", border: "none", cursor: "pointer",
            color: copied ? "var(--green)" : "var(--text-muted)",
            padding: "2px", flexShrink: 0,
          }}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>
        )}
      </div>
    </div>
  );
}

export function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{
        fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase",
        color: "var(--text-dim)", marginBottom: 4,
      }}>
        {title}
      </div>
      {children}
    </div>
  );
}
