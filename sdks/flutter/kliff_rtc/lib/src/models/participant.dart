// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'package:livekit_client/livekit_client.dart';
import 'enums.dart';

/// A participant in a Kliff RTC room (local or remote).
class KliffParticipant {
  final Participant _inner;

  const KliffParticipant(this._inner);

  /// Unique identity string within the room.
  String get identity => _inner.identity;

  /// Display name (falls back to identity).
  String get name => _inner.name ?? identity;

  /// Whether this is the local (self) participant.
  bool get isLocal => _inner is LocalParticipant;

  /// Participant is currently speaking.
  bool get isSpeaking => _inner.isSpeaking;

  /// Microphone is muted or not publishing audio.
  bool get isMicMuted => !_inner.hasAudio;

  /// Camera is off or not publishing video.
  bool get isCameraOff => !_inner.hasVideo;

  /// Connection quality to the media server.
  KliffConnectionQuality get connectionQuality => switch (_inner.connectionQuality) {
        ConnectionQuality.excellent => KliffConnectionQuality.excellent,
        ConnectionQuality.good => KliffConnectionQuality.good,
        ConnectionQuality.poor => KliffConnectionQuality.poor,
        ConnectionQuality.lost => KliffConnectionQuality.lost,
        _ => KliffConnectionQuality.unknown,
      };

  /// Role metadata encoded in token — returns null if not set by backend.
  KliffRole? get role {
    final meta = _inner.metadata;
    if (meta == null) return null;
    // Backend encodes: {"role": "host"} in token metadata
    try {
      final decoded = meta.replaceAll(RegExp(r'[{}"]'), '');
      final parts = Map.fromEntries(
        decoded.split(',').map((e) {
          final kv = e.split(':');
          return MapEntry(kv[0].trim(), kv.length > 1 ? kv[1].trim() : '');
        }),
      );
      return switch (parts['role']) {
        'host' => KliffRole.host,
        'co_host' => KliffRole.coHost,
        'guest' => KliffRole.guest,
        'viewer' => KliffRole.viewer,
        'moderator' => KliffRole.moderator,
        _ => null,
      };
    } catch (_) {
      return null;
    }
  }

  /// Whether this participant can publish tracks.
  bool get canPublish => role?.canPublish ?? _inner.hasAudio || _inner.hasVideo;

  /// The first video track, if any (camera or screen share).
  VideoTrack? get videoTrack =>
      _inner.videoTrackPublications.firstOrNull?.track as VideoTrack?;

  /// The first audio track, if any.
  AudioTrack? get audioTrack =>
      _inner.audioTrackPublications.firstOrNull?.track as AudioTrack?;

  /// Internal — access the underlying participant within the SDK only.
  @internal
  Participant get internalParticipant => _inner;

  @override
  bool operator ==(Object other) =>
      other is KliffParticipant && other.identity == identity;

  @override
  int get hashCode => identity.hashCode;

  @override
  String toString() => 'KliffParticipant($identity, role: $role)';
}
