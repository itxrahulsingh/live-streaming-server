// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState, useEffect, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Copy, CheckCircle, AlertCircle, Check } from "lucide-react";
import { apiPost, apiPatch, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";
import Link from "next/link";

type CreateResponse = { id: string; name: string; credential: string; credential_prefix: string; created_at: string };

type AppFeatures = {
  egress_enabled: boolean;
  allowed_room_types: string[];
  max_participants: number | null;
  token_ttl_max: number;
  webhooks_enabled: boolean;
  screen_share_enabled: boolean;
};

const ALL_ROOM_TYPES = ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"] as const;
const ROOM_TYPE_LABEL: Record<string, string> = {
  one_to_one: "1-to-1", group_call: "Group call", voice_room: "Voice room",
  pk_battle: "PK Battle", broadcast: "Broadcast",
};

const DEFAULT_FEATURES: AppFeatures = {
  egress_enabled: true,
  allowed_room_types: ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"],
  max_participants: null,
  token_ttl_max: 7200,
  webhooks_enabled: true,
  screen_share_enabled: true,
};

export default function NewAppPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [features, setFeatures] = useState<AppFeatures>({ ...DEFAULT_FEATURES });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; name: string; credential: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [countdown, setCountdown] = useState(8);

  useEffect(() => {
    if (!created) return;
    if (countdown <= 0) { router.push(`/apps/${created.id}`); return; }
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [created, countdown, router]);

  async function create(e: FormEvent) {
    e.preventDefault();
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setCreating(true); setError(null);
    try {
      const res = await apiPost<CreateResponse>("/admin/apps", { name }, token);
      // Patch features right after creation (non-default values only need saving)
      await apiPatch(`/admin/apps/${res.id}/features`, features, token);
      setCreated({ id: res.id, name: res.name, credential: res.credential });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to create application.");
    } finally { setCreating(false); }
  }

  function copy() {
    if (!created) return;
    void navigator.clipboard.writeText(created.credential);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function toggleRoomType(rt: string) {
    setFeatures(f => {
      const active = f.allowed_room_types.includes(rt);
      const next = active ? f.allowed_room_types.filter(t => t !== rt) : [...f.allowed_room_types, rt];
      return { ...f, allowed_room_types: next.length ? next : f.allowed_room_types };
    });
  }

  if (created) {
    return (
      <div className="page">
        <div className="page-header">
          <div>
            <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <CheckCircle size={20} style={{ color: "var(--green)" }} /> Application created
            </h1>
            <div className="subtitle">Copy your credential before leaving this page.</div>
          </div>
        </div>

        <div className="panel" style={{ maxWidth: 600 }}>
          <div className="panel-body" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="alert alert-success" style={{ gap: 8 }}>
              <CheckCircle size={15} style={{ flexShrink: 0 }} />
              <strong>"{created.name}" created successfully.</strong>
            </div>

            <div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 6, fontWeight: 500 }}>
                API Credential — this will <strong>not</strong> be shown again
              </div>
              <div className="code-block" style={{ wordBreak: "break-all", fontSize: 13, padding: "12px 16px" }}>
                {created.credential}
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button className="btn btn-primary" onClick={copy}>
                {copied ? <><CheckCircle size={13} /> Copied!</> : <><Copy size={13} /> Copy credential</>}
              </button>
              <button className="btn btn-ghost" onClick={() => router.push(`/apps/${created.id}`)}>
                Go to analytics
              </button>
              <button className="btn btn-ghost" onClick={() => router.push(`/apps/${created.id}/edit`)}>
                Edit features
              </button>
              <span style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: "auto" }}>
                Redirecting in {countdown}s…
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <Link href="/apps" className="btn btn-ghost btn-sm" style={{ marginBottom: 8, display: "inline-flex", alignItems: "center", gap: 4 }}>
            <ArrowLeft size={14} /> Apps
          </Link>
          <h1>Register new application</h1>
          <div className="subtitle">Configure your app and get an API credential.</div>
        </div>
      </div>

      {error && <div className="alert alert-error"><AlertCircle size={15} style={{ flexShrink: 0 }} />{error}</div>}

      <form onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 640 }}>

        {/* Name */}
        <div className="panel">
          <div className="panel-header"><h2>Application details</h2></div>
          <div className="panel-body" style={{ padding: 20 }}>
            <label className="form-label" htmlFor="app-name">Application name</label>
            <input
              id="app-name"
              type="text"
              required
              minLength={1}
              maxLength={200}
              className="form-input"
              placeholder="e.g. My Mobile App"
              value={name}
              onChange={e => setName(e.target.value)}
              autoFocus
              style={{ maxWidth: 400 }}
            />
          </div>
        </div>

        {/* Features */}
        <div className="panel">
          <div className="panel-header"><h2>Features</h2></div>
          <div className="panel-body" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 20 }}>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 12 }}>
              {([
                { key: "egress_enabled",      label: "Recording / Egress",   desc: "Allow recording and stream egress" },
                { key: "webhooks_enabled",     label: "Webhooks",             desc: "Send room lifecycle webhooks" },
                { key: "screen_share_enabled", label: "Screen share",         desc: "Allow screen sharing" },
              ] as const).map(({ key, label, desc }) => (
                <label
                  key={key}
                  style={{
                    display: "flex", alignItems: "flex-start", justifyContent: "space-between",
                    padding: "10px 14px", background: "var(--bg-inset)", borderRadius: 8,
                    cursor: "pointer", border: "1px solid var(--border)", gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{label}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>{desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={features[key]}
                    onChange={e => setFeatures(f => ({ ...f, [key]: e.target.checked }))}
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
                  const active = features.allowed_room_types.includes(rt);
                  return (
                    <button key={rt} type="button" className={`btn btn-sm ${active ? "btn-primary" : "btn-ghost"}`} onClick={() => toggleRoomType(rt)}>
                      {active ? <Check size={11} /> : null}
                      {ROOM_TYPE_LABEL[rt]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Limits */}
        <div className="panel">
          <div className="panel-header"><h2>Limits</h2></div>
          <div className="panel-body" style={{ padding: 20 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              <div>
                <label style={{ fontSize: 12, color: "var(--text-muted)", display: "block", marginBottom: 6 }}>
                  Max participants <span style={{ color: "var(--text-dim)" }}>(blank = unlimited)</span>
                </label>
                <input
                  type="number" min={2} placeholder="Unlimited"
                  className="form-input"
                  value={features.max_participants ?? ""}
                  onChange={e => setFeatures(f => ({ ...f, max_participants: e.target.value === "" ? null : Number(e.target.value) }))}
                  style={{ width: "100%" }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--text-muted)", display: "block", marginBottom: 6 }}>
                  Token TTL max <span style={{ color: "var(--text-dim)" }}>(seconds)</span>
                </label>
                <input
                  type="number" min={60} max={86400}
                  className="form-input"
                  value={features.token_ttl_max}
                  onChange={e => setFeatures(f => ({ ...f, token_ttl_max: Number(e.target.value) }))}
                  style={{ width: "100%" }}
                />
                <span style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4, display: "block" }}>
                  = {Math.round(features.token_ttl_max / 60)} minutes
                </span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button type="submit" className="btn btn-primary" disabled={creating || !name.trim()}>
            {creating ? <span className="spinner" /> : <Plus size={14} />}
            {creating ? "Creating…" : "Create application"}
          </button>
          <Link href="/apps" className="btn btn-ghost">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
