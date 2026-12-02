// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'enums.dart';

/// Configuration passed to [KliffRtcEngine.joinRoom].
/// Replaces the Agora channel options + token bundle.
class KliffRoomConfig {
  /// The LiveKit server WebSocket URL (e.g. wss://livekit.example.com).
  final String serverUrl;

  /// Short-lived participant JWT issued by your backend via the Kliff RTC API.
  final String token;

  /// External room identifier — used for display and analytics only.
  final String roomId;

  /// Participant display name shown to other users.
  final String identity;

  /// Broadcaster = can publish; audience = receive-only.
  final KliffClientRole role;

  /// Room type — informational; enforced server-side.
  final KliffRoomType roomType;

  /// Enable adaptive stream quality (recommended).
  final bool adaptiveStream;

  /// Enable dynacast (selective subscription optimisation).
  final bool dynacast;

  const KliffRoomConfig({
    required this.serverUrl,
    required this.token,
    required this.roomId,
    required this.identity,
    this.role = KliffClientRole.broadcaster,
    this.roomType = KliffRoomType.groupCall,
    this.adaptiveStream = true,
    this.dynacast = true,
  });
}
