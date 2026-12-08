"use client";
// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { useState } from "react";
import JoinForm from "./JoinForm";
import Room from "./Room";

export type SessionConfig = {
  token: string;
  serverUrl: string;
  displayName: string;
  roomName: string;
};

export default function Page() {
  const [session, setSession] = useState<SessionConfig | null>(null);

  if (session) {
    return <Room session={session} onLeave={() => setSession(null)} />;
  }

  return <JoinForm onJoin={setSession} />;
}
