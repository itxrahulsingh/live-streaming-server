// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, use } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Save, Check, X as XIcon, AlertCircle, Activity,
} from "lucide-react";
import { apiGet, apiPatch, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import Link from "next/link";

type AppFeatures = {
  egress_enabled: boolean;
  allowed_room_types: string[];
  max_participants: number | null;
  token_ttl_max: number;
  webhooks_enabled: boolean;
  screen_share_enabled: boolean;
};

type AppDetail = {
  id: string; name: string; credential_prefix: string;
  status: string; created_at: string; updated_at: string;
  features: AppFeatures;
};

const ALL_ROOM_TYPES = ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"] as const;
const ROOM_TYPE_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group call", voice_room: "Voice room",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};

function statusBadge(s: string) {
  const cls = s === "active" ? "badge-green" : s === "suspended" ? "badge-yellow" : "badge-red";
  return <span className={`badge ${cls}`}>{s}</span>;
}

export default function EditAppPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const [app, setApp] = useState<AppDetail | null>(null);
  const [draft, setDraft] = useState<AppFeatures | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true);
    apiGet<AppDetail>(`/admin/apps/${id}`, token)
      .then(data => {
        setApp(data);
        setDraft(data.features);
      })
      .catch(err => {
        if (err instanceof ApiError && err.status === 401) router.push("/login");
        else if (err instanceof ApiError && err.status === 404) router.push("/apps");
        else setError("Failed to load application.");
      })
      .finally(() => setLoading(false));
  }, [id, router]);

  async function save() {
    if (!draft) return;
    const token = getToken();
    if (!token) return;
    setSaving(true); setMsg(null);
    try {
      const updated = await apiPatch<AppFeatures>(`/admin/apps/${id}/features`, draft, token);
      setDraft(updated);
      setMsg({ text: "Saved successfully", ok: true });
      setTimeout(() => setMsg(null), 3000);
    } catch {
      setMsg({ text: "Failed to save", ok: false });
    } finally { setSaving(false); }
  }

  if (loading) {
    return <div className="page"><div className="empty-state"><span className="spinner" /></div></div>;
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <Link href="/apps" className="btn btn-ghost btn-sm" style={{ marginBottom: 8, display: "inline-flex", alignItems: "center", gap: 4 }}>
            <ArrowLeft size={14} /> Apps
          </Link>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {app?.name}
            {app && statusBadge(app.status)}
          </h1>
          <div className="subtitle" style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <span>ID: <code style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{id}</code></span>
            <span>Credential prefix: <code style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{app?.credential_prefix}…</code></span>
            <span style={{ color: "var(--text-dim)", fontSize: 12 }}>
              Created {app ? new Date(app.created_at).toLocaleDateString() : "—"}
            </span>
          </div>
        </div>
        <Link
          href={`/apps/${id}`}
          className="btn btn-ghost btn-sm"
          style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
        >
          <Activity size={13} /> Analytics
        </Link>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      {draft && (
        <>
          {/* Feature toggles */}
          <div className="panel" style={{ marginBottom: 20 }}>
            <div className="panel-header">
              <h2>Features</h2>
            </div>
            <div className="panel-body" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 20 }}>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 }}>
                {([
                  { key: "egress_enabled",      label: "Recording / Egress",    desc: "Allow recording and stream egress" },
                  { key: "webhooks_enabled",     label: "Webhooks",              desc: "Send room lifecycle webhooks" },
                  { key: "screen_share_enabled", label: "Screen share",          desc: "Allow participants to share screen" },
                ] as const).map(({ key, label, desc }) => (
                  <label
                    key={key}
                    style={{
                      display: "flex", alignItems: "flex-start", justifyContent: "space-between",
                      padding: "12px 14px", background: "var(--bg-inset)", borderRadius: 8,
                      cursor: "pointer", border: "1px solid var(--border)", gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>{label}</div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>{desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft[key]}
                      onChange={e => setDraft(d => d ? { ...d, [key]: e.target.checked } : d)}
                      style={{ width: 16, height: 16, accentColor: "var(--accent)", cursor: "pointer", flexShrink: 0, marginTop: 2 }}
                    />
                  </label>
                ))}
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Allowed room types
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {ALL_ROOM_TYPES.map(rt => {
                    const active = draft.allowed_room_types.includes(rt);
                    return (
                      <button
                        key={rt}
                        className={`btn btn-sm ${active ? "btn-primary" : "btn-ghost"}`}
                        onClick={() => setDraft(d => {
                          if (!d) return d;
                          const next = active
                            ? d.allowed_room_types.filter(t => t !== rt)
                            : [...d.allowed_room_types, rt];
                          return { ...d, allowed_room_types: next.length ? next : d.allowed_room_types };
                        })}
                      >
                        {active ? <Check size={11} /> : null}
                        {ROOM_TYPE_LABEL[rt] ?? rt}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 6 }}>
                  At least one type must remain enabled.
                </div>
              </div>

            </div>
          </div>

          {/* Limits */}
          <div className="panel" style={{ marginBottom: 20 }}>
            <div className="panel-header"><h2>Limits</h2></div>
            <div className="panel-body" style={{ padding: 20 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 20 }}>
                <div>
                  <label style={{ fontSize: 12, color: "var(--text-muted)", display: "block", marginBottom: 6 }}>
                    Max participants per room <span style={{ color: "var(--text-dim)" }}>(blank = unlimited)</span>
                  </label>
                  <input
                    type="number"
                    className="form-input"
                    min={2}
                    placeholder="Unlimited"
                    value={draft.max_participants ?? ""}
                    onChange={e => setDraft(d => d ? { ...d, max_participants: e.target.value === "" ? null : Number(e.target.value) } : d)}
                    style={{ width: "100%" }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "var(--text-muted)", display: "block", marginBottom: 6 }}>
                    Token TTL max <span style={{ color: "var(--text-dim)" }}>(seconds, 60–86400)</span>
                  </label>
                  <input
                    type="number"
                    className="form-input"
                    min={60}
                    max={86400}
                    value={draft.token_ttl_max}
                    onChange={e => setDraft(d => d ? { ...d, token_ttl_max: Number(e.target.value) } : d)}
                    style={{ width: "100%" }}
                  />
                  <span style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4, display: "block" }}>
                    = {Math.round(draft.token_ttl_max / 60)} minutes
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Save bar */}
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button className="btn btn-primary" onClick={save} disabled={saving} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Save size={14} />{saving ? "Saving…" : "Save changes"}
            </button>
            <Link href="/apps" className="btn btn-ghost">Cancel</Link>
            {msg && (
              <span style={{ fontSize: 13, color: msg.ok ? "var(--green)" : "var(--red)", display: "flex", alignItems: "center", gap: 4 }}>
                {msg.ok ? <Check size={13} /> : <XIcon size={13} />}{msg.text}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
