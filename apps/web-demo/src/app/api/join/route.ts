// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Server-side proxy — keeps App Secret out of the browser entirely.
// The browser sends { room_name, display_name, role } and gets back { token, server_url }.
// App Key + Secret live in env vars on the server only.

import { NextRequest, NextResponse } from "next/server";

const CONTROL_API = process.env.CONTROL_API_URL ?? "http://localhost:8080";
const APP_KEY     = process.env.KLIFF_APP_KEY    ?? "";
const APP_SECRET  = process.env.KLIFF_APP_SECRET ?? "";
const APP_ID      = process.env.KLIFF_APP_ID     ?? "";

export async function POST(req: NextRequest) {
  if (!APP_KEY || !APP_SECRET || !APP_ID) {
    return NextResponse.json(
      { error: { code: "NOT_CONFIGURED", message: "KLIFF_APP_KEY / KLIFF_APP_SECRET / KLIFF_APP_ID not set on server" } },
      { status: 503 },
    );
  }

  let body: { room_name?: string; display_name?: string; role?: string; user_id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid JSON" } }, { status: 400 });
  }

  const { room_name, display_name, role = "guest", user_id } = body;
  if (!room_name) {
    return NextResponse.json({ error: { code: "BAD_REQUEST", message: "room_name is required" } }, { status: 400 });
  }

  const credential = Buffer.from(`${APP_KEY}:${APP_SECRET}`).toString("base64");

  // 1. Create (or reuse) the session using room_name as the idempotency key
  const sessionRes = await fetch(`${CONTROL_API}/api/v1/sessions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${APP_KEY}:${APP_SECRET}`,
      "X-App-Key": APP_KEY,
      "X-App-Secret": APP_SECRET,
    },
    body: JSON.stringify({
      app_id: APP_ID,
      external_room_id: room_name,
      room_type: "group_call",
      host_user_id: user_id ?? "demo-user",
      idempotency_key: `demo-${room_name}`,
    }),
  }).catch(err => { throw new Error(`Cannot reach control-api: ${err.message}`); });

  if (!sessionRes.ok && sessionRes.status !== 409) {
    const j = await sessionRes.json().catch(() => ({}));
    return NextResponse.json(j, { status: sessionRes.status });
  }

  const session = await sessionRes.json();
  const sessionId = session.session_id;

  // 2. Issue a token for this participant
  const identity = user_id ?? `demo-${Date.now()}`;
  const tokenRes = await fetch(`${CONTROL_API}/api/v1/sessions/${sessionId}/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${APP_KEY}:${APP_SECRET}`,
    },
    body: JSON.stringify({ user_id: identity, role, display_name: display_name ?? identity }),
  }).catch(err => { throw new Error(`Token request failed: ${err.message}`); });

  if (!tokenRes.ok) {
    const j = await tokenRes.json().catch(() => ({}));
    return NextResponse.json(j, { status: tokenRes.status });
  }

  const tokenData = await tokenRes.json();
  // Return only token + server_url — never the credential
  return NextResponse.json({
    token: tokenData.token,
    server_url: tokenData.server_url,
    session_id: sessionId,
    expires_at: tokenData.expires_at,
  });
}
