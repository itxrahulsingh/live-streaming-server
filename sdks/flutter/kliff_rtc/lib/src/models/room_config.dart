// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'enums.dart';

/// Token bundle returned by your backend for a participant.
///
/// Your backend calls the Kliff RTC Control API (`POST /sessions` +
/// `POST /sessions/{id}/token`) and returns this to the mobile app.
/// Never pass API keys or secrets to Flutter.
class KliffTokenBundle {
  /// WebSocket URL of the RTC media server (e.g. `wss://rtc.example.com`).
  final String serverUrl;

  /// Short-lived participant JWT (typically 2 h TTL).
  final String token;

  /// Session ID from the control API — keep for analytics/debugging.
  final String sessionId;

  const KliffTokenBundle({
    required this.serverUrl,
    required this.token,
    required this.sessionId,
  });

  factory KliffTokenBundle.fromJson(Map<String, dynamic> json) =>
      KliffTokenBundle(
        serverUrl: json['server_url'] as String,
        token: json['token'] as String,
        sessionId: json['session_id'] as String,
      );
}

/// Full configuration for joining a room.
class KliffRoomConfig {
  /// Token bundle from your backend.
  final KliffTokenBundle bundle;

  /// Participant identity — unique within the room.
  final String identity;

  /// Display name shown to other participants.
  final String? displayName;

  /// Participant role — determines publish permissions.
  final KliffRole role;

  /// Room type — informational client-side; enforced server-side.
  final KliffRoomType roomType;

  /// Enable adaptive stream quality (recommended: true).
  final bool adaptiveStream;

  /// Enable dynacast selective subscription (recommended: true).
  final bool dynacast;

  /// Start with camera enabled (ignored for viewer role).
  final bool startWithCamera;

  /// Start with microphone enabled (ignored for viewer role).
  final bool startWithMic;

  const KliffRoomConfig({
    required this.bundle,
    required this.identity,
    this.displayName,
    this.role = KliffRole.guest,
    this.roomType = KliffRoomType.groupCall,
    this.adaptiveStream = true,
    this.dynacast = true,
    this.startWithCamera = true,
    this.startWithMic = true,
  });

  /// Voice-only preset — camera never published.
  KliffRoomConfig asVoiceOnly() => KliffRoomConfig(
        bundle: bundle,
        identity: identity,
        displayName: displayName,
        role: role,
        roomType: KliffRoomType.voiceRoom,
        adaptiveStream: adaptiveStream,
        dynacast: dynacast,
        startWithCamera: false,
        startWithMic: startWithMic,
      );
}
