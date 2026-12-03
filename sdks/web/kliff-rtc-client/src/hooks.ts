// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// React hooks — thin state wrappers over KliffRoom

import { useCallback, useEffect, useRef, useState } from "react";
import { KliffRoom } from "./KliffRoom.js";
import type {
  ConnectOptions,
  KliffParticipant,
  KliffRoomState,
  KliffTokenBundle,
} from "./types.js";

// Returns a stable KliffRoom instance and helpers for connecting/disconnecting.
export function useKliffRoom() {
  const roomRef = useRef<KliffRoom | null>(null);
  const [state, setState] = useState<KliffRoomState>({
    connectionState: "disconnected",
    participants: [],
    localParticipant: null,
    activeSpeakers: [],
    roomName: null,
  });

  if (!roomRef.current) {
    roomRef.current = new KliffRoom();
  }
  const room = roomRef.current;

  useEffect(() => {
    const sync = () => setState(room.state);

    room
      .on("connected",              sync)
      .on("disconnected",           sync)
      .on("reconnecting",           sync)
      .on("reconnected",            sync)
      .on("participantJoined",      sync)
      .on("participantLeft",        sync)
      .on("trackPublished",         sync)
      .on("trackUnpublished",       sync)
      .on("activeSpeakersChanged",  sync);

    return () => {
      room
        .off("connected",             sync)
        .off("disconnected",          sync)
        .off("reconnecting",          sync)
        .off("reconnected",           sync)
        .off("participantJoined",     sync)
        .off("participantLeft",       sync)
        .off("trackPublished",        sync)
        .off("trackUnpublished",      sync)
        .off("activeSpeakersChanged", sync);
      void room.disconnect();
    };
  }, [room]);

  const connect = useCallback(
    (bundle: KliffTokenBundle, opts?: ConnectOptions) => room.connect(bundle, opts),
    [room],
  );

  const disconnect = useCallback(() => room.disconnect(), [room]);

  const setCameraEnabled    = useCallback((v: boolean) => room.setCameraEnabled(v),    [room]);
  const setMicrophoneEnabled = useCallback((v: boolean) => room.setMicrophoneEnabled(v), [room]);
  const startScreenShare    = useCallback(() => room.startScreenShare(),               [room]);
  const stopScreenShare     = useCallback(() => room.stopScreenShare(),                [room]);

  return {
    room,
    state,
    connect,
    disconnect,
    setCameraEnabled,
    setMicrophoneEnabled,
    startScreenShare,
    stopScreenShare,
  };
}

// Subscribe to the full room state — re-renders whenever anything changes.
export function useKliffRoomState(room: KliffRoom): KliffRoomState {
  const [state, setState] = useState<KliffRoomState>(room.state);

  useEffect(() => {
    const sync = () => setState(room.state);
    room
      .on("connected",             sync)
      .on("disconnected",          sync)
      .on("reconnecting",          sync)
      .on("reconnected",           sync)
      .on("participantJoined",     sync)
      .on("participantLeft",       sync)
      .on("trackPublished",        sync)
      .on("trackUnpublished",      sync)
      .on("activeSpeakersChanged", sync);
    return () => {
      room
        .off("connected",             sync)
        .off("disconnected",          sync)
        .off("reconnecting",          sync)
        .off("reconnected",           sync)
        .off("participantJoined",     sync)
        .off("participantLeft",       sync)
        .off("trackPublished",        sync)
        .off("trackUnpublished",      sync)
        .off("activeSpeakersChanged", sync);
    };
  }, [room]);

  return state;
}

// Subscribe to a single participant by identity — returns null if not in the room.
export function useKliffParticipant(room: KliffRoom, identity: string): KliffParticipant | null {
  const state = useKliffRoomState(room);
  return state.participants.find(p => p.identity === identity) ?? null;
}
