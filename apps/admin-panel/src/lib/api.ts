// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

const BASE = process.env.NEXT_PUBLIC_CONTROL_API_URL || "http://localhost:8080";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (res.ok) return res.json() as Promise<T>;

  let code = "API_ERROR";
  let message = res.statusText;
  try {
    const body = await res.json() as { error?: { code?: string; message?: string } };
    code = body.error?.code ?? code;
    message = body.error?.message ?? message;
  } catch { /* ignore parse failure */ }
  throw new ApiError(res.status, code, message);
}

// credentials: "include" sends the httpOnly cookie automatically on every request.
// No token is read from JS — the browser handles it, invisible to XSS.

export async function apiPost<T>(path: string, body: unknown, _token?: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiGet<T>(path: string, _token?: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
  });
  return handleResponse<T>(res);
}

export async function apiPatch<T>(path: string, body: unknown, _token?: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiPut<T>(path: string, body: unknown, _token?: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiDelete<T>(path: string, _token?: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "DELETE",
    credentials: "include",
  });
  return handleResponse<T>(res);
}
