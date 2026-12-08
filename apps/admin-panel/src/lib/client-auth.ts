// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Client portal auth — mirrors lib/auth.ts but uses separate cookie and /portal/* endpoints.

const BASE = process.env.NEXT_PUBLIC_CONTROL_API_URL || "http://localhost:8080";

export type ClientSession = {
  id: string; email: string; name: string; company: string | null;
  plan_name: string | null; plan_display_name: string | null;
  max_sessions_per_month: number | null; max_apps: number | null;
  subscription_status: string | null; current_period_end: string | null;
};

let _loggedIn: boolean | null = null;

export async function clientLogin(email: string, password: string): Promise<{ name: string }> {
  const res = await fetch(`${BASE}/portal/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    let message = "Login failed. Check your credentials and try again.";
    try { const b = await res.json() as { error?: { message?: string } }; if (b.error?.message) message = b.error.message; } catch { /* */ }
    throw new Error(message);
  }
  const data = await res.json() as { name: string };
  _loggedIn = true;
  return data;
}

export async function clientLogout(): Promise<void> {
  _loggedIn = false;
  await fetch(`${BASE}/portal/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
}

export async function getClientSession(): Promise<ClientSession | null> {
  try {
    const res = await fetch(`${BASE}/portal/auth/me`, { credentials: "include" });
    if (!res.ok) { _loggedIn = false; return null; }
    _loggedIn = true;
    return res.json() as Promise<ClientSession>;
  } catch { _loggedIn = false; return null; }
}

export function getClientToken(): string | null {
  return _loggedIn === false ? null : "cookie";
}

export async function acceptInvite(token: string, password: string): Promise<{ name: string }> {
  const res = await fetch(`${BASE}/portal/auth/accept-invite`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ token, password }),
  });
  if (!res.ok) {
    let message = "Could not accept invite.";
    try { const b = await res.json() as { error?: { message?: string } }; if (b.error?.message) message = b.error.message; } catch { /* */ }
    throw new Error(message);
  }
  _loggedIn = true;
  return res.json() as Promise<{ name: string }>;
}

export async function getInviteInfo(token: string): Promise<{ name: string; email: string; company: string | null }> {
  const res = await fetch(`${BASE}/portal/auth/invite-info/${token}`);
  if (!res.ok) throw new Error("Invalid or expired invite link");
  return res.json() as Promise<{ name: string; email: string; company: string | null }>;
}
