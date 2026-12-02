// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

const TOKEN_KEY = "kliff_rtc_admin_token";
const EXPIRY_KEY = "kliff_rtc_admin_token_expires";

export function saveToken(token: string, expiresAt: string): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EXPIRY_KEY, expiresAt);
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem(TOKEN_KEY);
  const expiry = localStorage.getItem(EXPIRY_KEY);
  if (!token || !expiry) return null;
  if (new Date(expiry) <= new Date()) {
    clearToken();
    return null;
  }
  return token;
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EXPIRY_KEY);
}
