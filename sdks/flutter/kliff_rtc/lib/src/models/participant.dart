// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'package:livekit_client/livekit_client.dart';
import 'enums.dart';

/// Wraps a LiveKit [Participant] with Agora-compatible getters.
class KliffParticipant {
  final Participant _inner;

  const KliffParticipant(this._inner);

  /// Unique participant identity (maps to Agora uid as a string).
  String get identity => _inner.identity;

  String get name => _inner.name ?? identity;

  bool get isMuted => !_inner.hasAudio;
  bool get isVideoMuted => !_inner.hasVideo;
  bool get isSpeaking => _inner.isSpeaking;

  /// Whether this participant is the local user.
  bool get isLocal => _inner is LocalParticipant;

  KliffClientRole get role {
    if (_inner is LocalParticipant) {
      final lp = _inner as LocalParticipant;
      return lp.audioTrackPublications.isNotEmpty || lp.videoTrackPublications.isNotEmpty
          ? KliffClientRole.broadcaster
          : KliffClientRole.audience;
    }
    final rp = _inner as RemoteParticipant;
    return rp.audioTrackPublications.isNotEmpty || rp.videoTrackPublications.isNotEmpty
        ? KliffClientRole.broadcaster
        : KliffClientRole.audience;
  }

  /// Access the underlying LiveKit participant for advanced use.
  Participant get liveKitParticipant => _inner;
}
