// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Auth state is now held in an httpOnly cookie set by the API.
// No token is stored in JS — these helpers manage the in-memory login flag
// and communicate with the /admin/auth/me endpoint to verify sessions.

const BASE = process.env.NEXT_PUBLIC_CONTROL_API_URL || "http://localhost:8080";

// Keep a lightweight in-memory flag so components can avoid an extra round-trip
// after a fresh login within the same page session. Reset on hard reload automatically.
let _loggedIn: boolean | null = null;

export async function login(email: string, password: string): Promise<{ role: string }> {
  const res = await fetch(`${BASE}/admin/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    let message = "Login failed. Check your credentials and try again.";
    try {
      const body = await res.json() as { error?: { message?: string } };
      if (body.error?.message) message = body.error.message;
    } catch { /* ignore */ }
    throw new Error(message);
  }

  const data = await res.json() as { role: string };
  _loggedIn = true;
  return data;
}

export async function logout(): Promise<void> {
  _loggedIn = false;
  await fetch(`${BASE}/admin/auth/logout`, {
    method: "POST",
    credentials: "include",
  }).catch(() => {});
}

// Verify the cookie is still valid by calling /me. Returns null if not authenticated.
export async function getSession(): Promise<{ id: string; email: string; role: string } | null> {
  try {
    const res = await fetch(`${BASE}/admin/auth/me`, { credentials: "include" });
    if (!res.ok) { _loggedIn = false; return null; }
    _loggedIn = true;
    return res.json() as Promise<{ id: string; email: string; role: string }>;
  } catch {
    _loggedIn = false;
    return null;
  }
}

// Quick synchronous check for components that already know the state.
// Falls back to null (unknown) on first load — call getSession() to confirm.
export function isLoggedIn(): boolean | null {
  return _loggedIn;
}

// Legacy compat — existing pages call getToken() as a truthy check before making requests.
// Return a non-null sentinel so they proceed; the actual auth is the cookie.
export function getToken(): string | null {
  return _loggedIn === false ? null : "cookie";
}

export function saveToken(_token: string, _expiresAt: string): void {
  // No-op — token lives in httpOnly cookie now.
  _loggedIn = true;
}

export function clearToken(): void {
  _loggedIn = false;
  void logout();
}
