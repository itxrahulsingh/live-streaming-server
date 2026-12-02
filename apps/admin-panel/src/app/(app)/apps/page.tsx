// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState, useCallback, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AppWindow, Plus, Copy, ChevronLeft, ChevronRight, CheckCircle, AlertCircle } from "lucide-react";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { getToken } from "@/lib/auth";

type App = { id: string; name: string; credential_prefix: string; status: string; created_at: string };
type PagedResponse = { items: App[]; total: number };
type CreateResponse = { id: string; name: string; credential: string; credential_prefix: string; created_at: string };

const PAGE_SIZE = 20;

export default function AppsPage() {
  const router = useRouter();
  const [apps, setApps] = useState<App[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newCredential, setNewCredential] = useState<{ id: string; credential: string } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p: number) => {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setError(null);
    setLoading(true);
    try {
      const data = await apiGet<PagedResponse>(`/admin/apps?limit=${PAGE_SIZE}&offset=${p * PAGE_SIZE}`, token);
      setApps(data.items);
      setTotal(data.total);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else setError("Failed to load applications.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(page); }, [load, page]);

  async function create(e: FormEvent) {
    e.preventDefault();
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    setCreating(true);
    setError(null);
    try {
      const res = await apiPost<CreateResponse>("/admin/apps", {
        name: newName,
        allowed_room_types: ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"],
      }, token);
      setNewCredential({ id: res.id, credential: res.credential });
      setNewName("");
      void load(page);
    } catch {
      setError("Failed to create application.");
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string, name: string) {
    const token = getToken();
    if (!token) { router.push("/login"); return; }
    if (!confirm(`Revoke "${name}"? All tokens will stop working immediately.`)) return;
    setRevoking(id);
    try {
      await apiPost(`/admin/apps/${id}/revoke`, {}, token);
      void load(page);
    } catch {
      setError("Failed to revoke application.");
    } finally {
      setRevoking(null);
    }
  }

  function copyCredential() {
    if (newCredential) {
      void navigator.clipboard.writeText(newCredential.credential);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Applications</h1>
          <div className="subtitle">{total} registered app{total !== 1 ? "s" : ""}</div>
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          {error}
        </div>
      )}

      {/* New credential banner */}
      {newCredential && (
        <div className="alert alert-success" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <CheckCircle size={15} style={{ flexShrink: 0 }} />
            <strong>Application created — copy this credential now. It will not be shown again.</strong>
          </div>
          <div className="code-block">{newCredential.credential}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={copyCredential}>
              {copied ? <><CheckCircle size={13} /> Copied</> : <><Copy size={13} /> Copy</>}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setNewCredential(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Create form */}
      <div className="panel" style={{ marginBottom: 24 }}>
        <div className="panel-header">
          <h2>Register new application</h2>
        </div>
        <div className="panel-body">
          <form onSubmit={create} style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
            <div style={{ flex: 1 }}>
              <label className="form-label" htmlFor="app-name">Application name</label>
              <input
                id="app-name" type="text" required minLength={1} maxLength={200}
                className="form-input"
                placeholder="e.g. My Mobile App"
                value={newName} onChange={e => setNewName(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? <span className="spinner" /> : <Plus size={15} />}
              {creating ? "Creating…" : "Create app"}
            </button>
          </form>
        </div>
      </div>

      {/* Apps table */}
      <div className="panel">
        <div className="table-wrap">
          {loading ? (
            <div className="empty-state"><span className="spinner" /></div>
          ) : apps.length === 0 ? (
            <div className="empty-state">
              <AppWindow size={32} />
              <p>No applications registered yet.</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Credential prefix</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {apps.map(a => (
                  <tr key={a.id}>
                    <td style={{ fontWeight: 500 }}>{a.name}</td>
                    <td className="mono">{a.credential_prefix}…</td>
                    <td>
                      <span className={`badge ${a.status === "active" ? "badge-green" : "badge-red"}`}>
                        {a.status}
                      </span>
                    </td>
                    <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {new Date(a.created_at).toLocaleString()}
                    </td>
                    <td>
                      {a.status === "active" && (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => void revoke(a.id, a.name)}
                          disabled={revoking === a.id}
                        >
                          {revoking === a.id ? <span className="spinner" /> : "Revoke"}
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
