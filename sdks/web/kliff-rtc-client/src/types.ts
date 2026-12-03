// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

export type KliffRole = "host" | "co_host" | "guest" | "viewer" | "moderator";

export type KliffRoomType =
  | "one_to_one"
  | "group_call"
  | "voice_room"
  | "pk_battle"
  | "broadcast";

export type KliffConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "failed";

export type KliffParticipant = {
  identity:    string;
  name:        string | null;
  isLocal:     boolean;
  isPublisher: boolean;
  isSpeaking:  boolean;
  metadata:    string | null;
  tracks: {
    camera?:      MediaStreamTrack | null;
    microphone?:  MediaStreamTrack | null;
    screenShare?: MediaStreamTrack | null;
  };
};

export type KliffRoomState = {
  connectionState: KliffConnectionState;
  participants:    KliffParticipant[];
  localParticipant: KliffParticipant | null;
  activeSpeakers:  string[];        // identities
  roomName:        string | null;
};

export type KliffRoomEvents = {
  connected:        () => void;
  disconnected:     (reason?: string) => void;
  reconnecting:     () => void;
  reconnected:      () => void;
  participantJoined: (participant: KliffParticipant) => void;
  participantLeft:  (identity: string) => void;
  trackPublished:   (identity: string, kind: "camera" | "microphone" | "screen_share") => void;
  trackUnpublished: (identity: string, kind: "camera" | "microphone" | "screen_share") => void;
  activeSpeakersChanged: (speakers: string[]) => void;
  error:            (err: Error) => void;
};

export type ConnectOptions = {
  /** Display name shown to other participants. */
  displayName?: string;
  /** Publish camera on join. Default true for host/co_host/guest, false for viewer. */
  camera?: boolean;
  /** Publish microphone on join. Default true for host/co_host/guest, false for viewer. */
  microphone?: boolean;
  /** Adaptive simulcast (improves quality on poor connections). Default true. */
  simulcast?: boolean;
};

export type KliffTokenBundle = {
  token:      string;
  server_url: string;
  expires_at: string;
};
