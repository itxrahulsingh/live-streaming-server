// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Developer Test Lab — in-browser RTC testing for all call types with live diagnostics.
"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import {
  Room, RoomEvent, Track, type Participant, type TrackPublication,
  createLocalTracks, type LocalVideoTrack, type LocalAudioTrack,
  DisconnectReason, type ConnectionQuality, ConnectionState,
} from "livekit-client";
import {
  Mic, MicOff, Video, VideoOff, Monitor, PhoneOff,
  Plus, Users, Radio, AlertCircle, Copy, CheckCircle,
  Wifi, WifiOff, BarChart2, RefreshCw, FlaskConical,
  Volume2, Signal, Clock, ChevronDown, ChevronUp,
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { getToken } from "@/lib/auth";

type AppOption = { id: string; name: string };
type SessionResult = { session_id: string; room_name: string };
type TokenResult = { token: string; server_url: string; role: string };

type Stats = {
  bytesSent: number; bytesReceived: number;
  packetLoss: number; roundTripTime: number;
  jitter: number; audioLevel: number;
  connectionQuality: string; connectionState: string;
  participantCount: number; publishedTracks: number;
  fps?: number; resolution?: string;
};

const ROOM_TYPES = [
  { value: "group_call",  label: "Group call",   desc: "Multi-party video + audio",          icon: "🎥" },
  { value: "voice_room",  label: "Voice room",    desc: "Audio only — no video",              icon: "🎙️" },
  { value: "one_to_one",  label: "1-to-1 call",   desc: "Private two-person call",            icon: "📞" },
  { value: "pk_battle",   label: "PK battle",     desc: "Two hosts side-by-side",             icon: "⚔️" },
  { value: "broadcast",   label: "Broadcast",     desc: "Host streams to many viewers",       icon: "📡" },
];

const ROLES = [
  { value: "host",      label: "Host",      desc: "Publish + moderate" },
  { value: "co_host",   label: "Co-host",   desc: "Publish alongside host (PK battle)" },
  { value: "guest",     label: "Guest",     desc: "Publish" },
  { value: "viewer",    label: "Viewer",    desc: "Receive only — cannot publish" },
  { value: "moderator", label: "Moderator", desc: "Publish + kick/mute others" },
];

const QUALITY_COLOR: Record<string, string> = {
  excellent: "#3fb950", good: "#57ab5a", poor: "#d29922", lost: "#f85149", unknown: "#848d97",
};

function qualityBar(q: string) {
  const bars = q === "excellent" ? 4 : q === "good" ? 3 : q === "poor" ? 2 : q === "lost" ? 1 : 0;
  return (
    <div style={{ display: "flex", gap: 2, alignItems: "flex-end", height: 14 }}>
      {[1,2,3,4].map(i => (
        <div key={i} style={{ width: 4, height: i * 3, background: i <= bars ? QUALITY_COLOR[q] : "var(--border)", borderRadius: 1 }} />
      ))}
    </div>
  );
}

function fmt(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes/1024).toFixed(1)} KB`;
  return `${(bytes/(1024*1024)).toFixed(2)} MB`;
}

function fmtMs(ms: number) { return `${ms.toFixed(0)} ms`; }

// Single participant video tile
function ParticipantTile({ participant, isLocal }: { participant: Participant; isLocal: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoTrack, setVideoTrack] = useState<TrackPublication | null>(null);
  const [muted, setMuted] = useState(false);
  const [quality, setQuality] = useState<string>("unknown");

  useEffect(() => {
    function update() {
      const camPub = participant.getTrackPublication(Track.Source.Camera) ?? null;
      // For remote participants the track is only available after subscription
      setVideoTrack(camPub?.isSubscribed !== false ? camPub : null);
      setMuted(participant.getTrackPublication(Track.Source.Microphone)?.isMuted ?? true);
      setQuality((participant.connectionQuality as unknown as string) || "unknown");
    }
    update();
    const events = ["connectionQualityChanged","trackPublished","trackUnpublished","trackMuted","trackUnmuted","trackSubscribed","trackUnsubscribed"] as Parameters<typeof participant.on>[0][];
    events.forEach(e => participant.on(e, update));
    return () => { events.forEach(e => participant.off(e, update)); };
  }, [participant]);

  useEffect(() => {
    const track = videoTrack?.track;
    if (!videoRef.current || !track) return;
    track.attach(videoRef.current);
    return () => { track.detach(); };
  }, [videoTrack]);

  const noVideo = !videoTrack || videoTrack.isMuted;

  return (
    <div style={{
      position: "relative", borderRadius: 10, overflow: "hidden",
      background: "var(--bg-panel)", border: "1px solid var(--border)",
      aspectRatio: "16/9", display: "flex", alignItems: "center", justifyContent: "center",
      minWidth: 220,
    }}>
      {!noVideo
        ? <video ref={videoRef} autoPlay muted={isLocal} playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : <div style={{ fontSize: 36, fontWeight: 700, color: "var(--accent)" }}>
            {(participant.name ?? participant.identity)[0]?.toUpperCase()}
          </div>
      }
      <div style={{ position: "absolute", top: 6, right: 6 }}>{qualityBar(quality)}</div>
      <div style={{
        position: "absolute", bottom: 0, left: 0, right: 0,
        background: "linear-gradient(transparent, rgba(0,0,0,0.65))",
        padding: "12px 8px 6px", display: "flex", justifyContent: "space-between", alignItems: "center",
      }}>
        <span style={{ color: "#fff", fontSize: 11, fontWeight: 600 }}>
          {participant.name ?? participant.identity}{isLocal && " (you)"}
        </span>
        <div style={{ display: "flex", gap: 3 }}>
          {muted && <MicOff size={10} color="#f85149" />}
          {noVideo && <VideoOff size={10} color="#848d97" />}
        </div>
      </div>
    </div>
  );
}

// Live diagnostics panel
function DiagnosticsPanel({ stats, onRefresh }: { stats: Stats | null; onRefresh: () => void }) {
  const [open, setOpen] = useState(true);
  if (!stats) return null;
  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-header" style={{ cursor: "pointer" }} onClick={() => setOpen(o => !o)}>
        <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <BarChart2 size={15} /> Live diagnostics
          <span className="badge badge-green" style={{ fontSize: 10 }}>live</span>
        </h2>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button className="btn btn-ghost btn-sm" onClick={e => { e.stopPropagation(); onRefresh(); }}><RefreshCw size={12} /></button>
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </div>
      {open && (
        <div className="panel-body" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10 }}>
          {[
            { label: "Connection", value: stats.connectionState, icon: <Wifi size={13} />, color: stats.connectionState === "connected" ? "var(--green)" : "var(--red)" },
            { label: "Quality",    value: stats.connectionQuality, icon: qualityBar(stats.connectionQuality), color: QUALITY_COLOR[stats.connectionQuality] },
            { label: "RTT",        value: fmtMs(stats.roundTripTime), icon: <Clock size={13} />, color: "var(--text)" },
            { label: "Jitter",     value: fmtMs(stats.jitter), icon: <Signal size={13} />, color: stats.jitter > 50 ? "var(--red)" : "var(--text)" },
            { label: "Packet loss", value: `${stats.packetLoss.toFixed(1)}%`, icon: <WifiOff size={13} />, color: stats.packetLoss > 5 ? "var(--red)" : "var(--text)" },
            { label: "Audio level", value: `${Math.round(stats.audioLevel * 100)}%`, icon: <Volume2 size={13} />, color: "var(--text)" },
            { label: "Sent",       value: fmt(stats.bytesSent), icon: <BarChart2 size={13} />, color: "var(--text)" },
            { label: "Received",   value: fmt(stats.bytesReceived), icon: <BarChart2 size={13} />, color: "var(--text)" },
            { label: "Participants", value: String(stats.participantCount), icon: <Users size={13} />, color: "var(--text)" },
            { label: "Published tracks", value: String(stats.publishedTracks), icon: <Radio size={13} />, color: "var(--text)" },
            ...(stats.fps !== undefined ? [{ label: "FPS", value: `${stats.fps.toFixed(0)}`, icon: <Video size={13} />, color: "var(--text)" }] : []),
            ...(stats.resolution ? [{ label: "Resolution", value: stats.resolution, icon: <Monitor size={13} />, color: "var(--text)" }] : []),
          ].map(item => (
            <div key={item.label} style={{ background: "var(--bg)", borderRadius: 8, padding: "10px 12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4, color: "var(--text-muted)", fontSize: 11 }}>
                {item.icon} {item.label}
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: item.color }}>{item.value}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TestLabPage() {
  const [apps, setApps] = useState<AppOption[]>([]);
  const [appId, setAppId] = useState("");
  const [roomType, setRoomType] = useState("group_call");
  const [roomId, setRoomId] = useState(() => `lab-${Date.now()}`);
  const [identity, setIdentity] = useState(() => `tester-${Math.floor(Math.random() * 1000)}`);
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState("host");

  const [step, setStep] = useState<"config" | "joining" | "in-room">("config");
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [rtcRoom, setLivekitRoom] = useState<string | null>(null);
  const [tokenInfo, setTokenInfo] = useState<TokenResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const roomRef = useRef<Room | null>(null);
  const [connected, setConnected] = useState(false);
  const [connState, setConnState] = useState<string>("disconnected");
  const [localParticipant, setLocalParticipant] = useState<Participant | null>(null);
  const [remoteParticipants, setRemoteParticipants] = useState<Participant[]>([]);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [stats, setStats] = useState<Stats | null>(null);
  const statsTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    apiGet<{ items: AppOption[] }>("/admin/apps?limit=100", token)
      .then(r => { setApps(r.items); if (r.items[0]) setAppId(r.items[0].id); })
      .catch(() => {});
  }, []);

  function copyText(text: string, key: string) {
    void navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  }

  async function collectStats(room: Room): Promise<Stats> {
    const lp = room.localParticipant;

    // ConnectionQuality and ConnectionState are string enums in livekit-client v2
    const qualStr = (lp.connectionQuality as string) || "unknown";
    const cs = (room.state as string) || "unknown";

    let bytesSent = 0, bytesReceived = 0, packetLoss = 0, rtt = 0, jitter = 0;
    let fps: number | undefined; let resolution: string | undefined;

    // Resolution from attached video element
    for (const pub of lp.trackPublications.values()) {
      const track = pub.track;
      if (!track) continue;
      if (track.kind === Track.Kind.Video) {
        const el = track.attachedElements[0] as HTMLVideoElement | undefined;
        if (el && el.videoWidth) resolution = `${el.videoWidth}×${el.videoHeight}`;
      }
    }

    // Access pcManager via internal engine — path: room.engine.pcManager.{publisher,subscriber}
    type PcManager = { publisher?: { getStats(): Promise<RTCStatsReport> }; subscriber?: { getStats(): Promise<RTCStatsReport> } };
    type Engine = { pcManager?: PcManager };
    const engine = (room as unknown as { engine?: Engine })?.engine;
    const pcm = engine?.pcManager;

    const reports: RTCStatsReport[] = [];
    try {
      if (pcm?.publisher) reports.push(await pcm.publisher.getStats());
      if (pcm?.subscriber) reports.push(await pcm.subscriber.getStats());
    } catch { /* getStats may fail if pc is closed */ }

    for (const report of reports) {
      report.forEach((s: RTCStats) => {
        if (s.type === "outbound-rtp") {
          bytesSent += (s as RTCOutboundRtpStreamStats).bytesSent ?? 0;
          if ((s as RTCOutboundRtpStreamStats).kind === "video") {
            fps = (s as RTCOutboundRtpStreamStats & { framesPerSecond?: number }).framesPerSecond ?? fps;
          }
        }
        if (s.type === "inbound-rtp") {
          bytesReceived += (s as RTCInboundRtpStreamStats).bytesReceived ?? 0;
          const pr = s as RTCInboundRtpStreamStats & { packetsLost?: number; packetsReceived?: number };
          const total = (pr.packetsLost ?? 0) + (pr.packetsReceived ?? 0);
          if (total > 0) packetLoss = Math.max(packetLoss, ((pr.packetsLost ?? 0) / total) * 100);
          jitter = Math.max(jitter, ((s as RTCInboundRtpStreamStats).jitter ?? 0) * 1000);
        }
        if (s.type === "candidate-pair" && (s as RTCIceCandidatePairStats).state === "succeeded") {
          rtt = Math.max(rtt, ((s as RTCIceCandidatePairStats).currentRoundTripTime ?? 0) * 1000);
        }
      });
    }

    return {
      bytesSent, bytesReceived, packetLoss, roundTripTime: rtt, jitter,
      audioLevel: lp.audioLevel ?? 0,
      connectionQuality: qualStr,
      connectionState: cs,
      participantCount: 1 + room.remoteParticipants.size,
      publishedTracks: lp.trackPublications.size,
      fps, resolution,
    };
  }

  function startStatsTimer(room: Room) {
    statsTimer.current = setInterval(() => {
      void collectStats(room).then(setStats);
    }, 2000);
  }

  async function join() {
    setError(null);
    setStep("joining");
    const adminToken = getToken();
    if (!adminToken || !appId) { setError("Select an app first."); setStep("config"); return; }

    try {
      const sess = await apiPost<SessionResult>(
        "/admin/test-session",
        { app_id: appId, external_room_id: roomId, room_type: roomType, host_user_id: identity },
        adminToken,
      );
      setSessionId(sess.session_id);
      setLivekitRoom(sess.room_name);

      const tok = await apiPost<TokenResult>(
        "/admin/test-token",
        { session_id: sess.session_id, identity, display_name: displayName || identity, role },
        adminToken,
      );
      setTokenInfo(tok);

      const room = new Room({ adaptiveStream: true, dynacast: true });

      function syncParticipants() {
        setLocalParticipant(room.localParticipant);
        setRemoteParticipants(Array.from(room.remoteParticipants.values()));
        void collectStats(room).then(setStats);
      }

      room.on(RoomEvent.ParticipantConnected, syncParticipants);
      room.on(RoomEvent.ParticipantDisconnected, syncParticipants);
      room.on(RoomEvent.TrackSubscribed, syncParticipants);
      room.on(RoomEvent.TrackUnsubscribed, syncParticipants);
      room.on(RoomEvent.TrackMuted, syncParticipants);
      room.on(RoomEvent.TrackUnmuted, syncParticipants);
      room.on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
        // ConnectionState is a string enum in livekit-client v2
        setConnState(state as unknown as string);
      });
      room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        if (statsTimer.current) clearInterval(statsTimer.current);
        setConnected(false);
        setRemoteParticipants([]);
        if (reason !== DisconnectReason.CLIENT_INITIATED) {
          setError(`Disconnected: ${reason !== undefined ? DisconnectReason[reason] : "unknown"}`);
          setStep("config");
        }
      });

      const audioOnly = roomType === "voice_room" || role === "viewer";
      const tracks = await createLocalTracks({
        audio: role !== "viewer",
        video: !audioOnly && role !== "viewer",
      });

      await room.connect(tok.server_url, tok.token, { autoSubscribe: true });
      roomRef.current = room;
      setConnected(true);

      for (const track of tracks) {
        await room.localParticipant.publishTrack(track);
      }

      syncParticipants();
      startStatsTimer(room);
      setStep("in-room");
    } catch (e: unknown) {
      setError((e as Error).message ?? "Failed to join");
      setStep("config");
    }
  }

  async function toggleMic() {
    const room = roomRef.current;
    if (!room) return;
    await room.localParticipant.setMicrophoneEnabled(!micOn);
    setMicOn(m => !m);
  }

  async function toggleCam() {
    const room = roomRef.current;
    if (!room) return;
    await room.localParticipant.setCameraEnabled(!camOn);
    setCamOn(c => !c);
  }

  async function shareScreen() {
    const room = roomRef.current;
    if (!room) return;
    try { await room.localParticipant.setScreenShareEnabled(true); } catch { /* cancelled */ }
  }

  async function leave() {
    if (statsTimer.current) clearInterval(statsTimer.current);
    const room = roomRef.current;
    if (room) { await room.disconnect(); roomRef.current = null; }
    setConnected(false); setRemoteParticipants([]); setLocalParticipant(null); setStats(null);
    setStep("config"); setSessionId(null); setTokenInfo(null);
  }

  const allParticipants = localParticipant ? [localParticipant, ...remoteParticipants] : remoteParticipants;
  const selectedType = ROOM_TYPES.find(r => r.value === roomType);

  // ── IN-ROOM view ─────────────────────────────────────────────────────────────
  if (step === "in-room" && connected) {
    return (
      <div className="page">
        <div className="page-header">
          <div>
            <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--green)", display: "inline-block" }} />
              {selectedType?.icon} {selectedType?.label}
              <span className="badge" style={{ background: connState === "connected" ? "rgba(63,185,80,0.15)" : "rgba(248,81,73,0.15)", color: connState === "connected" ? "var(--green)" : "var(--red)", fontSize: 11 }}>
                {connState}
              </span>
            </h1>
            <div className="subtitle" style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
              {rtcRoom} · {allParticipants.length} participant{allParticipants.length !== 1 ? "s" : ""} · role: {role}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className={`btn btn-sm ${micOn ? "btn-ghost" : "btn-danger"}`} onClick={toggleMic}>
              {micOn ? <Mic size={13} /> : <MicOff size={13} />} {micOn ? "Mute" : "Unmute"}
            </button>
            {roomType !== "voice_room" && role !== "viewer" && (
              <button className={`btn btn-sm ${camOn ? "btn-ghost" : "btn-danger"}`} onClick={toggleCam}>
                {camOn ? <Video size={13} /> : <VideoOff size={13} />} {camOn ? "Cam off" : "Cam on"}
              </button>
            )}
            {role !== "viewer" && (
              <button className="btn btn-ghost btn-sm" onClick={shareScreen}><Monitor size={13} /> Share</button>
            )}
            <button className="btn btn-danger" onClick={leave}><PhoneOff size={13} /> Leave</button>
          </div>
        </div>

        {/* Info strip */}
        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          {[
            { k: "sid", label: "Session ID", val: sessionId! },
            { k: "room", label: "Room", val: rtcRoom! },
            { k: "token", label: "Token (truncated)", val: tokenInfo!.token.slice(0, 48) + "…", full: tokenInfo!.token },
          ].map(item => (
            <div key={item.k} style={{ display: "flex", gap: 8, alignItems: "center", background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: 7, padding: "6px 10px", flex: "1 1 200px", minWidth: 0 }}>
              <span style={{ fontSize: 10, color: "var(--text-muted)", flexShrink: 0 }}>{item.label}</span>
              <code style={{ fontSize: 10, fontFamily: "var(--font-mono)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.val}</code>
              <button className="btn btn-ghost btn-sm" style={{ padding: "1px 5px", flexShrink: 0 }} onClick={() => copyText(item.full ?? item.val, item.k)}>
                {copied === item.k ? <CheckCircle size={11} color="var(--green)" /> : <Copy size={11} />}
              </button>
            </div>
          ))}
        </div>

        {/* Multi-tab hint */}
        <div style={{ marginBottom: 12, padding: "8px 12px", background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.2)", borderRadius: 8, fontSize: 12, color: "var(--text-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
          <Users size={14} style={{ flexShrink: 0, marginTop: 1, color: "var(--accent)" }} />
          <span>
            To add more participants: <strong style={{ color: "var(--text)" }}>open a new tab → same Room ID <code style={{ fontFamily: "var(--font-mono)", background: "var(--bg)", padding: "1px 4px", borderRadius: 3 }}>{roomId}</code></strong>, different identity + role.
            {roomType === "pk_battle" && " For PK battle: use co_host in the second tab."}
            {roomType === "broadcast" && " For broadcast: use viewer in the second tab."}
          </span>
        </div>

        {/* Diagnostics */}
        <DiagnosticsPanel stats={stats} onRefresh={() => { if (roomRef.current) void collectStats(roomRef.current).then(setStats); }} />

        {/* Video grid — PK battle: fixed 2 columns; broadcast: 1 large + rest small; default: auto-fill */}
        <div style={{
          display: "grid",
          gridTemplateColumns:
            roomType === "pk_battle"  ? "1fr 1fr" :
            roomType === "broadcast"  ? "2fr 1fr" :
            roomType === "one_to_one" ? "1fr 1fr" :
            "repeat(auto-fill, minmax(240px, 1fr))",
          gap: 12,
        }}>
          {allParticipants.map(p => (
            <ParticipantTile key={p.identity} participant={p} isLocal={p.identity === localParticipant?.identity} />
          ))}
          {allParticipants.length === 0 && (
            <div className="empty-state" style={{ gridColumn: "1 / -1" }}><Users size={32} /><p>Waiting for participants…</p></div>
          )}
        </div>
      </div>
    );
  }

  // ── CONFIG view ───────────────────────────────────────────────────────────────
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}><FlaskConical size={20} /> Test Lab</h1>
          <div className="subtitle">Test all call types in-browser — no Flutter, no SDK needed</div>
        </div>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 16 }}><AlertCircle size={14} style={{ flexShrink: 0 }} /> {error}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, maxWidth: 860, marginBottom: 20 }}>
        {/* Left: Session */}
        <div className="panel">
          <div className="panel-header"><h2>Session</h2></div>
          <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="form-group">
              <label className="form-label">App</label>
              <select value={appId} onChange={e => setAppId(e.target.value)} className="form-input">
                {apps.length === 0 && <option value="">— create an app first —</option>}
                {apps.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Call type</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {ROOM_TYPES.map(r => (
                  <button key={r.value} onClick={() => setRoomType(r.value)} style={{
                    background: roomType === r.value ? "rgba(59,130,246,0.15)" : "var(--bg)",
                    border: `1px solid ${roomType === r.value ? "var(--accent)" : "var(--border)"}`,
                    borderRadius: 8, padding: "8px 10px", cursor: "pointer", textAlign: "left",
                    color: "var(--text)", transition: "all 0.1s",
                  }}>
                    <div style={{ fontSize: 15, marginBottom: 2 }}>{r.icon} {r.label}</div>
                    <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{r.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Room ID <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>(shared across tabs for same room)</span></label>
              <div style={{ display: "flex", gap: 6 }}>
                <input value={roomId} onChange={e => setRoomId(e.target.value)} className="form-input" style={{ flex: 1 }} />
                <button className="btn btn-ghost btn-sm" onClick={() => setRoomId(`lab-${Date.now()}`)}>New</button>
                <button className="btn btn-ghost btn-sm" onClick={() => copyText(roomId, "rid")}>
                  {copied === "rid" ? <CheckCircle size={12} color="var(--green)" /> : <Copy size={12} />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Participant */}
        <div className="panel">
          <div className="panel-header"><h2>Participant</h2></div>
          <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="form-group">
              <label className="form-label">Identity <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>(unique per room)</span></label>
              <input value={identity} onChange={e => setIdentity(e.target.value)} className="form-input" />
            </div>

            <div className="form-group">
              <label className="form-label">Display name</label>
              <input value={displayName} onChange={e => setDisplayName(e.target.value)} className="form-input" placeholder={identity} />
            </div>

            <div className="form-group">
              <label className="form-label">Role</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {ROLES.map(r => (
                  <label key={r.value} style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", padding: "6px 10px", borderRadius: 7, background: role === r.value ? "rgba(59,130,246,0.1)" : "transparent", border: `1px solid ${role === r.value ? "var(--accent)" : "transparent"}` }}>
                    <input type="radio" name="role" value={r.value} checked={role === r.value} onChange={() => setRole(r.value)} style={{ accentColor: "var(--accent)" }} />
                    <div>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{r.label}</span>
                      <span style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 6 }}>{r.desc}</span>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scenario guide */}
      <div className="panel" style={{ maxWidth: 860, marginBottom: 20 }}>
        <div className="panel-header"><h2>Scenario guide</h2></div>
        <div className="panel-body">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
            {[
              { type: "group_call",  tabs: [{ role: "host", note: "publishes video+audio" }, { role: "guest", note: "publishes video+audio" }, { role: "viewer", note: "watch only" }] },
              { type: "voice_room",  tabs: [{ role: "host", note: "audio only" }, { role: "guest", note: "audio only" }] },
              { type: "one_to_one",  tabs: [{ role: "host", note: "caller" }, { role: "guest", note: "callee" }] },
              { type: "pk_battle",   tabs: [{ role: "host", note: "streamer A" }, { role: "co_host", note: "streamer B" }, { role: "viewer", note: "audience" }] },
              { type: "broadcast",   tabs: [{ role: "host", note: "streams to all" }, { role: "viewer", note: "watch only" }] },
            ].map(s => {
              const rt = ROOM_TYPES.find(r => r.value === s.type)!;
              return (
                <div key={s.type} style={{ background: "var(--bg)", borderRadius: 8, padding: "10px 12px" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{rt.icon} {rt.label}</div>
                  {s.tabs.map((t, i) => (
                    <div key={i} style={{ display: "flex", gap: 6, fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>
                      <span style={{ color: "var(--accent)", fontWeight: 600, minWidth: 60 }}>Tab {i+1}:</span>
                      <span><strong style={{ color: "var(--text)" }}>{t.role}</strong> — {t.note}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <button
        className="btn btn-primary"
        style={{ padding: "11px 28px", fontSize: 15 }}
        onClick={join}
        disabled={step === "joining" || !appId}
      >
        {step === "joining"
          ? <><span className="spinner" style={{ width: 15, height: 15 }} /> Joining…</>
          : <><Radio size={15} /> {selectedType?.icon} Join {selectedType?.label}</>
        }
      </button>
      {!appId && <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>Go to Apps and create an app first.</div>}
    </div>
  );
}
