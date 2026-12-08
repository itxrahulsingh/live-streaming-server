"use client";
// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import { useEffect, useRef, useState, useCallback } from "react";
import {
  Room as LKRoom,
  RoomEvent,
  Track,
  VideoPresets,
  type RemoteParticipant,
  type LocalParticipant,
  type Participant,
  type TrackPublication,
  type RemoteTrack,
  type LocalTrack,
} from "livekit-client";
import type { SessionConfig } from "./page";

type ConnState = "connecting" | "connected" | "reconnecting" | "failed" | "disconnected";

type ParticipantView = {
  identity: string;
  name: string;
  isLocal: boolean;
  videoTrack: MediaStreamTrack | null;
  audioTrack: MediaStreamTrack | null;
  micMuted: boolean;
  camOff: boolean;
  isSpeaking: boolean;
};

function buildView(p: Participant, isLocal: boolean): ParticipantView {
  const camPub = p.getTrackPublication(Track.Source.Camera);
  const micPub = p.getTrackPublication(Track.Source.Microphone);
  return {
    identity: p.identity,
    name: p.name ?? p.identity,
    isLocal,
    videoTrack: camPub?.track?.mediaStreamTrack ?? null,
    audioTrack: micPub?.track?.mediaStreamTrack ?? null,
    micMuted: micPub?.isMuted ?? true,
    camOff: !camPub || camPub.isMuted,
    isSpeaking: p.isSpeaking,
  };
}

function VideoTile({ view, muted }: { view: ParticipantView; muted?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (videoRef.current && view.videoTrack) {
      videoRef.current.srcObject = new MediaStream([view.videoTrack]);
    } else if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [view.videoTrack]);

  useEffect(() => {
    if (audioRef.current && view.audioTrack && !view.isLocal) {
      audioRef.current.srcObject = new MediaStream([view.audioTrack]);
    }
  }, [view.audioTrack, view.isLocal]);

  const S: Record<string, React.CSSProperties> = {
    tile: {
      position: "relative", background: "#1a1d27",
      borderRadius: 12, overflow: "hidden", aspectRatio: "16/9",
      border: view.isSpeaking ? "2px solid var(--success)" : "2px solid var(--border)",
      transition: "border-color 0.2s",
    },
    video: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
    avatar: {
      position: "absolute", inset: 0, display: "flex", alignItems: "center",
      justifyContent: "center", fontSize: 32, fontWeight: 700,
      background: "linear-gradient(135deg, #2a2d3a, #1a1d27)",
      color: "var(--text-muted)",
    },
    name: {
      position: "absolute", bottom: 8, left: 10,
      fontSize: 12, fontWeight: 600, background: "rgba(0,0,0,0.7)",
      padding: "2px 8px", borderRadius: 6, color: "#fff",
    },
    muted: {
      position: "absolute", bottom: 8, right: 10,
      background: "rgba(224,82,82,0.85)", borderRadius: 6,
      padding: "2px 6px", fontSize: 11, color: "#fff",
    },
    you: {
      position: "absolute", top: 8, left: 10,
      background: "rgba(108,99,255,0.85)", borderRadius: 6,
      padding: "2px 6px", fontSize: 11, color: "#fff",
    },
  };

  return (
    <div style={S.tile}>
      <video ref={videoRef} autoPlay playsInline style={S.video}
        hidden={view.camOff} muted={muted ?? view.isLocal} />
      {!view.isLocal && <audio ref={audioRef} autoPlay />}
      {view.camOff && (
        <div style={S.avatar}>
          {(view.name[0] ?? "?").toUpperCase()}
        </div>
      )}
      <div style={S.name}>{view.name}</div>
      {view.isLocal && <div style={S.you}>You</div>}
      {view.micMuted && <div style={S.muted}>🔇</div>}
    </div>
  );
}

type Props = { session: SessionConfig; onLeave: () => void };

export default function Room({ session, onLeave }: Props) {
  const roomRef = useRef<LKRoom | null>(null);
  const [connState, setConnState] = useState<ConnState>("connecting");
  const [participants, setParticipants] = useState<ParticipantView[]>([]);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshParticipants = useCallback((room: LKRoom) => {
    const local = room.localParticipant;
    const remotes = [...room.remoteParticipants.values()];
    setParticipants([
      buildView(local, true),
      ...remotes.map(p => buildView(p, false)),
    ]);
  }, []);

  useEffect(() => {
    const room = new LKRoom({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
    });
    roomRef.current = room;

    const refresh = () => refreshParticipants(room);

    room
      .on(RoomEvent.Connected, () => { setConnState("connected"); refresh(); })
      .on(RoomEvent.Reconnecting, () => setConnState("reconnecting"))
      .on(RoomEvent.Reconnected, () => { setConnState("connected"); refresh(); })
      .on(RoomEvent.Disconnected, () => setConnState("disconnected"))
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackPublished, (_pub: TrackPublication, _p: RemoteParticipant) => refresh())
      .on(RoomEvent.TrackUnpublished, (_pub: TrackPublication, _p: RemoteParticipant) => refresh())
      .on(RoomEvent.TrackSubscribed, (_track: RemoteTrack, _pub: TrackPublication, _p: RemoteParticipant) => refresh())
      .on(RoomEvent.LocalTrackPublished, (_pub: TrackPublication, _p: LocalParticipant) => refresh())
      .on(RoomEvent.LocalTrackUnpublished, (_pub: TrackPublication, _p: LocalParticipant) => refresh())
      .on(RoomEvent.ActiveSpeakersChanged, refresh)
      .on(RoomEvent.MediaDevicesError, (err: Error) => setError(err.message));

    room.connect(session.serverUrl, session.token, { autoSubscribe: true })
      .then(async () => {
        await room.localParticipant.enableCameraAndMicrophone();
        refresh();
      })
      .catch(err => {
        setConnState("failed");
        setError(err instanceof Error ? err.message : String(err));
      });

    return () => { room.disconnect(); };
  }, [session, refreshParticipants]);

  async function toggleMic() {
    const room = roomRef.current;
    if (!room) return;
    const next = !micOn;
    await room.localParticipant.setMicrophoneEnabled(next);
    setMicOn(next);
    refreshParticipants(room);
  }

  async function toggleCam() {
    const room = roomRef.current;
    if (!room) return;
    const next = !camOn;
    await room.localParticipant.setCameraEnabled(next);
    setCamOn(next);
    refreshParticipants(room);
  }

  async function toggleScreen() {
    const room = roomRef.current;
    if (!room) return;
    const next = !sharing;
    await room.localParticipant.setScreenShareEnabled(next);
    setSharing(next);
  }

  function leave() {
    roomRef.current?.disconnect();
    onLeave();
  }

  const stateColor: Record<ConnState, string> = {
    connecting: "var(--warn)", connected: "var(--success)",
    reconnecting: "var(--warn)", failed: "var(--danger)", disconnected: "var(--text-muted)",
  };

  const cols = participants.length <= 1 ? 1
    : participants.length <= 4 ? 2
    : participants.length <= 9 ? 3 : 4;

  const S: Record<string, React.CSSProperties> = {
    page: { display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" },
    header: {
      display: "flex", alignItems: "center", gap: 12, padding: "12px 20px",
      background: "var(--bg-card)", borderBottom: "1px solid var(--border)",
      flexShrink: 0,
    },
    logo: { fontWeight: 700, fontSize: 16, color: "var(--accent)" },
    roomName: { color: "var(--text-muted)", fontSize: 13 },
    dot: {
      width: 8, height: 8, borderRadius: "50%", marginLeft: "auto",
      background: stateColor[connState],
    },
    stateLabel: { fontSize: 12, color: stateColor[connState] },
    grid: {
      flex: 1, overflow: "auto", padding: 16,
      display: "grid",
      gridTemplateColumns: `repeat(${cols}, 1fr)`,
      gap: 12, alignContent: "start",
    },
    controls: {
      display: "flex", gap: 10, justifyContent: "center", padding: "14px 20px",
      background: "var(--bg-card)", borderTop: "1px solid var(--border)", flexShrink: 0,
    },
    btn: (active: boolean, danger?: boolean): React.CSSProperties => ({
      padding: "10px 20px", borderRadius: 8, fontWeight: 600,
      background: danger ? "var(--danger)" : active ? "var(--accent)" : "#2a2d3a",
      color: "#fff",
    }),
    err: {
      position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)",
      background: "var(--danger)", color: "#fff", padding: "10px 20px",
      borderRadius: 8, fontSize: 13, zIndex: 999,
    },
    empty: {
      gridColumn: `1 / -1`, textAlign: "center", color: "var(--text-muted)",
      paddingTop: 60, fontSize: 15,
    },
  };

  return (
    <div style={S.page}>
      {error && <div style={S.err}>{error} <button onClick={() => setError(null)} style={{ marginLeft: 8, background: "none", color: "#fff", fontWeight: 700 }}>✕</button></div>}

      <div style={S.header}>
        <span style={S.logo}>Kliff RTC</span>
        <span style={S.roomName}>#{session.roomName}</span>
        <div style={S.dot} />
        <span style={S.stateLabel}>{connState}</span>
      </div>

      <div style={S.grid}>
        {participants.length === 0
          ? <div style={S.empty}>Connecting to room…</div>
          : participants.map(p => (
            <VideoTile key={p.identity} view={p} />
          ))
        }
      </div>

      <div style={S.controls}>
        <button style={S.btn(micOn)} onClick={toggleMic}>
          {micOn ? "🎙 Mic On" : "🔇 Mic Off"}
        </button>
        <button style={S.btn(camOn)} onClick={toggleCam}>
          {camOn ? "📷 Camera On" : "📷 Camera Off"}
        </button>
        <button style={S.btn(sharing)} onClick={toggleScreen}>
          {sharing ? "🖥 Stop Share" : "🖥 Share Screen"}
        </button>
        <button style={S.btn(false, true)} onClick={leave}>
          Leave
        </button>
      </div>
    </div>
  );
}
