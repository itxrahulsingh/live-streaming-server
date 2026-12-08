// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Layers, Plus, Edit2, X, AlertCircle, CheckCircle, XCircle,
} from "lucide-react";
import { apiGet, apiPost, apiPatch, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";

type Plan = {
  id: string;
  name: string;
  display_name: string;
  price_usd_month: string;
  max_sessions_per_month: number | null;
  max_participants_per_session: number | null;
  max_recording_minutes_per_month: number | null;
  max_apps: number | null;
  egress_enabled: boolean;
  hls_enabled: boolean;
  webhooks_enabled: boolean;
  screen_share_enabled: boolean;
  overage_price_per_minute: string | null;
  sort_order: number;
  is_public: boolean;
};

type DraftPlan = {
  _new?: boolean;
  id?: string;
  name?: string;
  display_name?: string;
  price_usd_month?: string | number;
  max_sessions_per_month?: number | null;
  max_participants_per_session?: number | null;
  max_recording_minutes_per_month?: number | null;
  max_apps?: number | null;
  egress_enabled?: boolean;
  hls_enabled?: boolean;
  webhooks_enabled?: boolean;
  screen_share_enabled?: boolean;
  overage_price_per_minute?: string | null;
  sort_order?: number;
  is_public?: boolean;
};

function fmtLimit(val: number | null, unit = "") {
  if (val == null) return "Unlimited";
  return `${val.toLocaleString()}${unit ? " " + unit : ""}`;
}

function Pill({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={`pill ${on ? "pill-on" : "pill-off"}`}>
      {on ? <CheckCircle size={10} /> : <XCircle size={10} />}
      {label}
    </span>
  );
}

function numOrNull(v: string): number | null {
  return v === "" ? null : Number(v);
}

const FEATURES: { key: keyof DraftPlan; label: string }[] = [
  { key: "egress_enabled",      label: "Recording / Egress" },
  { key: "hls_enabled",         label: "HLS Streaming" },
  { key: "webhooks_enabled",    label: "Webhooks" },
  { key: "screen_share_enabled",label: "Screen share" },
  { key: "is_public",           label: "Visible to public" },
];

function PlanModal({
  draft, saving, error,
  onChange, onClose, onSave,
}: {
  draft: DraftPlan;
  saving: boolean;
  error: string | null;
  onChange: (patch: Partial<DraftPlan>) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const isNew = !!draft._new;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{isNew ? "New plan" : `Edit — ${draft.display_name ?? ""}`}</h2>
          <button className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="modal-body">
          {isNew && (
            <div className="field-row">
              <div className="field">
                <label>Internal name</label>
                <input value={draft.name ?? ""} placeholder="pro" onChange={e => onChange({ name: e.target.value })} />
              </div>
              <div className="field">
                <label>Display name</label>
                <input value={draft.display_name ?? ""} placeholder="Pro" onChange={e => onChange({ display_name: e.target.value })} />
              </div>
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label>Price (USD / month)</label>
              <input type="number" min="0" step="0.01"
                value={draft.price_usd_month ?? ""}
                placeholder="0.00"
                onChange={e => onChange({ price_usd_month: e.target.value })} />
            </div>
            <div className="field">
              <label>Sort order</label>
              <input type="number" min="0"
                value={draft.sort_order ?? 99}
                onChange={e => onChange({ sort_order: Number(e.target.value) })} />
            </div>
          </div>

          <div style={{ font: "11px/1 var(--font)", color: "var(--text-muted)", marginBottom: 10, letterSpacing: "0.05em", textTransform: "uppercase", fontWeight: 600 }}>
            Limits <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(leave blank for unlimited)</span>
          </div>

          <div className="field-row">
            <div className="field">
              <label>Sessions / month</label>
              <input type="number" min="0"
                value={draft.max_sessions_per_month ?? ""}
                placeholder="Unlimited"
                onChange={e => onChange({ max_sessions_per_month: numOrNull(e.target.value) })} />
            </div>
            <div className="field">
              <label>Participants / session</label>
              <input type="number" min="0"
                value={draft.max_participants_per_session ?? ""}
                placeholder="Unlimited"
                onChange={e => onChange({ max_participants_per_session: numOrNull(e.target.value) })} />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>Recording min / month</label>
              <input type="number" min="0"
                value={draft.max_recording_minutes_per_month ?? ""}
                placeholder="Unlimited"
                onChange={e => onChange({ max_recording_minutes_per_month: numOrNull(e.target.value) })} />
            </div>
            <div className="field">
              <label>Max apps</label>
              <input type="number" min="0"
                value={draft.max_apps ?? ""}
                placeholder="Unlimited"
                onChange={e => onChange({ max_apps: numOrNull(e.target.value) })} />
            </div>
          </div>

          <div className="field">
            <label>Overage price (USD / min) — blank = hard block</label>
            <input type="number" min="0" step="0.0001"
              value={draft.overage_price_per_minute ?? ""}
              placeholder="Block on overage"
              onChange={e => onChange({ overage_price_per_minute: e.target.value || null })} />
          </div>

          <div style={{ font: "11px/1 var(--font)", color: "var(--text-muted)", marginBottom: 10, letterSpacing: "0.05em", textTransform: "uppercase", fontWeight: 600, marginTop: 4 }}>
            Features
          </div>
          <div className="check-group" style={{ marginBottom: 4 }}>
            {FEATURES.map(f => (
              <label key={f.key} className="check-item">
                <input type="checkbox"
                  checked={!!(draft as Record<string, unknown>)[f.key]}
                  onChange={e => onChange({ [f.key]: e.target.checked })} />
                {f.label}
              </label>
            ))}
          </div>

          {error && (
            <div className="alert alert-error" style={{ marginTop: 14 }}>
              <AlertCircle size={14} style={{ flexShrink: 0 }} /> {error}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={onSave} disabled={saving}>
            {saving ? <><span className="spinner" /> Saving…</> : "Save plan"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PlansPage() {
  const router = useRouter();
  const [plans, setPlans]     = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [draft, setDraft]     = useState<DraftPlan | null>(null);
  const [saving, setSaving]   = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setLoading(true); setError(null);
    try {
      const d = await apiGet<{ plans: Plan[] }>("/admin/plans", token);
      setPlans(d.plans);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load plans.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  function openNew() {
    setDraft({ _new: true, sort_order: 99, is_public: true, egress_enabled: false, hls_enabled: false, webhooks_enabled: true, screen_share_enabled: true, price_usd_month: 0 });
    setSaveError(null);
  }

  function openEdit(p: Plan) {
    setDraft({ ...p }); setSaveError(null);
  }

  async function save() {
    if (!draft) return;
    const token = getToken(); if (!token) return;
    setSaving(true); setSaveError(null);
    try {
      if (draft._new) {
        await apiPost("/admin/plans", draft, token);
      } else {
        await apiPatch(`/admin/plans/${draft.id}`, draft, token);
      }
      setDraft(null);
      await load();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : "Save failed.");
    } finally { setSaving(false); }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10, margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
            <Layers size={20} style={{ color: "var(--accent)" }} /> Subscription Plans
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
            Define plans and limits. Assign apps to plans via the Subscriptions page.
          </p>
        </div>
        <button className="btn btn-primary" onClick={openNew}>
          <Plus size={15} /> New plan
        </button>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertCircle size={15} style={{ flexShrink: 0 }} /> {error}
        </div>
      )}

      {loading && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "48px 0", color: "var(--text-muted)", justifyContent: "center" }}>
          <span className="spinner" /> Loading plans…
        </div>
      )}

      {!loading && plans.length > 0 && (
        <div className="plans-grid">
          {plans.map(p => (
            <div className="plan-card" key={p.id}>
              <div className="plan-card-header">
                <div>
                  <div className="plan-name">{p.display_name}</div>
                  <div className="plan-slug">{p.name}</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => openEdit(p)}>
                  <Edit2 size={13} /> Edit
                </button>
              </div>

              <div>
                <div className="plan-price">
                  ${parseFloat(p.price_usd_month).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                  <span> / month</span>
                </div>
              </div>

              <div className="plan-limits">
                <div className="plan-limit-row">
                  <span className="plan-limit-key">Sessions / mo</span>
                  <span className="plan-limit-val">{fmtLimit(p.max_sessions_per_month)}</span>
                </div>
                <div className="plan-limit-row">
                  <span className="plan-limit-key">Participants / session</span>
                  <span className="plan-limit-val">{fmtLimit(p.max_participants_per_session)}</span>
                </div>
                <div className="plan-limit-row">
                  <span className="plan-limit-key">Recording min / mo</span>
                  <span className="plan-limit-val">{fmtLimit(p.max_recording_minutes_per_month, "min")}</span>
                </div>
                <div className="plan-limit-row">
                  <span className="plan-limit-key">Max apps</span>
                  <span className="plan-limit-val">{fmtLimit(p.max_apps)}</span>
                </div>
                {p.overage_price_per_minute != null && (
                  <div className="plan-limit-row">
                    <span className="plan-limit-key">Overage</span>
                    <span className="plan-limit-val">${p.overage_price_per_minute}/min</span>
                  </div>
                )}
              </div>

              <div className="plan-features">
                <Pill on={p.egress_enabled}      label="Recording" />
                <Pill on={p.hls_enabled}         label="HLS" />
                <Pill on={p.webhooks_enabled}    label="Webhooks" />
                <Pill on={p.screen_share_enabled} label="Screen share" />
                <Pill on={p.is_public}           label="Public" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && plans.length === 0 && !error && (
        <div className="empty-state">
          <Layers size={36} />
          <p>No plans yet. Create one to start assigning apps.</p>
          <button className="btn btn-primary" onClick={openNew}><Plus size={14} /> New plan</button>
        </div>
      )}

      {draft && (
        <PlanModal
          draft={draft}
          saving={saving}
          error={saveError}
          onChange={patch => setDraft(d => ({ ...d!, ...patch }))}
          onClose={() => setDraft(null)}
          onSave={() => void save()}
        />
      )}
    </div>
  );
}
