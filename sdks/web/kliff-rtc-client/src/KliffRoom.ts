// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Core room client — wraps the underlying media SDK so customers never import it directly.

import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type Participant,
  type RemoteParticipant,
  type LocalParticipant,
  type TrackPublication,
} from "livekit-client";
import type {
  ConnectOptions,
  KliffConnectionState,
  KliffParticipant,
  KliffRoomEvents,
  KliffRoomState,
  KliffTokenBundle,
} from "./types.js";

type EventMap = KliffRoomEvents;
type Listener<K extends keyof EventMap> = EventMap[K];

function mapParticipant(p: Participant, isLocal: boolean): KliffParticipant {
  const camera      = p.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack ?? null;
  const microphone  = p.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack ?? null;
  const screenShare = p.getTrackPublication(Track.Source.ScreenShare)?.track?.mediaStreamTrack ?? null;
  return {
    identity:    p.identity,
    name:        p.name ?? null,
    isLocal,
    isPublisher: p.getTrackPublications().some(t => !t.isMuted),
    isSpeaking:  p.isSpeaking,
    metadata:    p.metadata ?? null,
    tracks: { camera, microphone, screenShare },
  };
}

export class KliffRoom {
  private readonly _room: Room;
  private readonly _listeners = new Map<keyof EventMap, Set<(...args: unknown[]) => void>>();

  constructor() {
    this._room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
    });
    this._wireEvents();
  }

  // ── Public API ───────────────────────────────────────────────────────────────

  async connect(bundle: KliffTokenBundle, opts: ConnectOptions = {}): Promise<void> {
    await this._room.connect(bundle.server_url, bundle.token, {
      autoSubscribe: true,
    });

    const isViewerRole = !this._canPublish();
    const publishCamera     = opts.camera     ?? !isViewerRole;
    const publishMicrophone = opts.microphone ?? !isViewerRole;

    if (publishCamera || publishMicrophone) {
      await this._room.localParticipant.enableCameraAndMicrophone();
      if (!publishCamera)     await this._room.localParticipant.setCameraEnabled(false);
      if (!publishMicrophone) await this._room.localParticipant.setMicrophoneEnabled(false);
    }

    if (opts.displayName) {
      await this._room.localParticipant.setName(opts.displayName);
    }
  }

  async disconnect(): Promise<void> {
    await this._room.disconnect();
  }

  async setCameraEnabled(enabled: boolean): Promise<void> {
    await this._room.localParticipant.setCameraEnabled(enabled);
  }

  async setMicrophoneEnabled(enabled: boolean): Promise<void> {
    await this._room.localParticipant.setMicrophoneEnabled(enabled);
  }

  async startScreenShare(): Promise<void> {
    await this._room.localParticipant.setScreenShareEnabled(true);
  }

  async stopScreenShare(): Promise<void> {
    await this._room.localParticipant.setScreenShareEnabled(false);
  }

  get state(): KliffRoomState {
    const remote = [...this._room.remoteParticipants.values()]
      .map(p => mapParticipant(p, false));
    const local = this._room.localParticipant
      ? mapParticipant(this._room.localParticipant, true)
      : null;
    return {
      connectionState: this._mapConnectionState(),
      participants: local ? [local, ...remote] : remote,
      localParticipant: local,
      activeSpeakers: this._room.activeSpeakers.map(p => p.identity),
      roomName: this._room.name ?? null,
    };
  }

  on<K extends keyof EventMap>(event: K, listener: Listener<K>): this {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event)!.add(listener as (...args: unknown[]) => void);
    return this;
  }

  off<K extends keyof EventMap>(event: K, listener: Listener<K>): this {
    this._listeners.get(event)?.delete(listener as (...args: unknown[]) => void);
    return this;
  }

  // ── Internal ─────────────────────────────────────────────────────────────────

  private _emit<K extends keyof EventMap>(event: K, ...args: Parameters<EventMap[K]>): void {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const fn of set) fn(...(args as unknown[]));
  }

  private _mapConnectionState(): KliffConnectionState {
    switch (this._room.state) {
      case "connected":     return "connected";
      case "connecting":    return "connecting";
      case "reconnecting":  return "reconnecting";
      case "disconnected":  return "disconnected";
      default:              return "disconnected";
    }
  }

  private _canPublish(): boolean {
    return this._room.localParticipant?.permissions?.canPublish ?? true;
  }

  private _trackKind(pub: TrackPublication): "camera" | "microphone" | "screen_share" | null {
    switch (pub.source) {
      case Track.Source.Camera:      return "camera";
      case Track.Source.Microphone:  return "microphone";
      case Track.Source.ScreenShare: return "screen_share";
      default: return null;
    }
  }

  private _wireEvents(): void {
    this._room
      .on(RoomEvent.Connected, () => {
        this._emit("connected");
      })
      .on(RoomEvent.Disconnected, (reason) => {
        this._emit("disconnected", reason?.toString());
      })
      .on(RoomEvent.Reconnecting, () => {
        this._emit("reconnecting");
      })
      .on(RoomEvent.Reconnected, () => {
        this._emit("reconnected");
      })
      .on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
        this._emit("participantJoined", mapParticipant(p, false));
      })
      .on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
        this._emit("participantLeft", p.identity);
      })
      .on(RoomEvent.TrackPublished, (_pub: TrackPublication, p: RemoteParticipant) => {
        const kind = this._trackKind(_pub);
        if (kind) this._emit("trackPublished", p.identity, kind);
      })
      .on(RoomEvent.TrackUnpublished, (_pub: TrackPublication, p: RemoteParticipant) => {
        const kind = this._trackKind(_pub);
        if (kind) this._emit("trackUnpublished", p.identity, kind);
      })
      .on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        this._emit("activeSpeakersChanged", speakers.map(s => s.identity));
      })
      .on(RoomEvent.MediaDevicesError, (err: Error) => {
        this._emit("error", err);
      });
  }
}
