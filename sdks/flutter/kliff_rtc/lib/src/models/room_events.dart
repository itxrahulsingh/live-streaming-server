// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'enums.dart';
import 'participant.dart';

/// Base class for all Kliff room events emitted by [KliffRoom.events].
sealed class KliffRoomEvent {}

// ── Connection ──────────────────────────────────────────────────────────────

class KliffConnectionStateChanged extends KliffRoomEvent {
  final KliffConnectionState state;
  final String? reason;
  KliffConnectionStateChanged(this.state, {this.reason});
}

// ── Participants ─────────────────────────────────────────────────────────────

class KliffParticipantJoined extends KliffRoomEvent {
  final KliffParticipant participant;
  KliffParticipantJoined(this.participant);
}

class KliffParticipantLeft extends KliffRoomEvent {
  final KliffParticipant participant;
  KliffParticipantLeft(this.participant);
}

class KliffActiveSpeakersChanged extends KliffRoomEvent {
  final List<KliffParticipant> speakers;
  KliffActiveSpeakersChanged(this.speakers);
}

// ── Media ────────────────────────────────────────────────────────────────────

class KliffMuteStateChanged extends KliffRoomEvent {
  final KliffParticipant participant;
  final bool micMuted;
  final bool cameraOff;
  KliffMuteStateChanged(this.participant, {required this.micMuted, required this.cameraOff});
}

class KliffRemoteVideoStateChanged extends KliffRoomEvent {
  final KliffParticipant participant;
  final bool enabled;
  KliffRemoteVideoStateChanged(this.participant, {required this.enabled});
}

class KliffConnectionQualityChanged extends KliffRoomEvent {
  final KliffParticipant participant;
  final KliffConnectionQuality quality;
  KliffConnectionQualityChanged(this.participant, this.quality);
}

// ── Room lifecycle ───────────────────────────────────────────────────────────

class KliffRoomEnded extends KliffRoomEvent {
  final String reason;
  KliffRoomEnded(this.reason);
}

class KliffError extends KliffRoomEvent {
  final String message;
  final Object? cause;
  KliffError(this.message, {this.cause});
}
