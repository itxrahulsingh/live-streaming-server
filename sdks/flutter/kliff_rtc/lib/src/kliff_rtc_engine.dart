// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';
import 'kliff_room.dart';
import 'models/room_config.dart';
import 'models/enums.dart';

/// Entry point for the Kliff RTC SDK.
///
/// Create one instance per app lifecycle. Obtain a token bundle from
/// [KliffTokenClient] (or your own backend service), then call [joinRoom].
///
/// ```dart
/// // 1. Init once at app start (native platforms only)
/// if (!kIsWeb) LiveKitClient.initialize();
///
/// // 2. Create engine
/// final engine = KliffRtcEngine();
///
/// // 3. Fetch token from your backend
/// final bundle = await myBackend.getToken(roomId, userId, role);
///
/// // 4. Join
/// final room = await engine.joinRoom(KliffRoomConfig(
///   bundle: bundle,
///   identity: userId,
///   role: KliffRole.host,
///   roomType: KliffRoomType.groupCall,
/// ));
///
/// // 5. Listen
/// room.events.listen((event) { ... });
///
/// // 6. Leave
/// await engine.leaveRoom();
/// ```
class KliffRtcEngine {
  KliffRoom? _currentRoom;

  /// Join a room using a [KliffRoomConfig] built from your backend token bundle.
  /// Automatically disconnects any existing room first.
  Future<KliffRoom> joinRoom(KliffRoomConfig config) async {
    await leaveRoom();

    final room = Room();
    await room.connect(
      config.bundle.serverUrl,
      config.bundle.token,
      roomOptions: RoomOptions(
        adaptiveStream: config.adaptiveStream,
        dynacast: config.dynacast,
      ),
    );

    final canPublish = config.role.canPublish;
    final useCamera = canPublish &&
        config.startWithCamera &&
        config.roomType != KliffRoomType.voiceRoom;
    final useMic = canPublish && config.startWithMic;

    if (useCamera) await room.localParticipant?.setCameraEnabled(true);
    if (useMic) await room.localParticipant?.setMicrophoneEnabled(true);

    _currentRoom = await KliffRoom.create(room);
    return _currentRoom!;
  }

  /// Leave the current room and release resources.
  Future<void> leaveRoom() async {
    if (_currentRoom != null) {
      await _currentRoom!.disconnect();
      _currentRoom = null;
    }
  }

  /// The active [KliffRoom], or null when not joined.
  KliffRoom? get currentRoom => _currentRoom;

  // ── Convenience pass-throughs ─────────────────────────────────────────────

  Future<void> setMicrophoneEnabled(bool enabled) =>
      _currentRoom?.setMicrophoneEnabled(enabled) ?? Future.value();

  Future<void> setCameraEnabled(bool enabled) =>
      _currentRoom?.setCameraEnabled(enabled) ?? Future.value();

  Future<void> switchCamera() =>
      _currentRoom?.switchCamera() ?? Future.value();

  Future<void> setScreenShareEnabled(bool enabled) =>
      _currentRoom?.setScreenShareEnabled(enabled) ?? Future.value();

  /// Call from your app's dispose / lifecycle end.
  Future<void> dispose() => leaveRoom();

  /// Initialize the LiveKit native layer. Call once at app startup on native
  /// platforms before any WebRTC usage. Safe to skip on web.
  static void initialize() {
    if (!kIsWeb) LiveKitClient.initialize();
  }
}
