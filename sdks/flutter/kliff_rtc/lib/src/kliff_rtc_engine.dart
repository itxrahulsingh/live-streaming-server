// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'dart:async';
import 'package:livekit_client/livekit_client.dart';
import 'kliff_room.dart';
import 'models/room_config.dart';
import 'models/enums.dart';

/// Entry point for the Kliff RTC SDK.
///
/// Replaces the Agora [RtcEngine] singleton. Use one instance per app lifecycle.
///
/// ```dart
/// final engine = KliffRtcEngine();
/// final room = await engine.joinRoom(config);
/// room.events.listen((event) { ... });
/// ```
class KliffRtcEngine {
  KliffRoom? _currentRoom;

  /// Join a room using a pre-fetched [KliffRoomConfig] from your backend.
  ///
  /// Your backend must call the Kliff RTC Control API to create a session and
  /// return a short-lived participant JWT. Never pass LiveKit API key/secret
  /// to Flutter — only the token and server URL.
  Future<KliffRoom> joinRoom(KliffRoomConfig config) async {
    // Disconnect any existing room before joining a new one.
    await leaveRoom();

    final room = Room();

    await room.connect(
      config.serverUrl,
      config.token,
      roomOptions: RoomOptions(
        adaptiveStream: config.adaptiveStream,
        dynacast: config.dynacast,
      ),
    );

    // Auto-publish tracks for broadcasters.
    if (config.role == KliffClientRole.broadcaster) {
      await room.localParticipant?.setCameraEnabled(true);
      await room.localParticipant?.setMicrophoneEnabled(true);
    }

    _currentRoom = await KliffRoom.create(room);
    return _currentRoom!;
  }

  /// Join a voice-only room (audio only, camera never published).
  Future<KliffRoom> joinVoiceRoom(KliffRoomConfig config) async {
    await leaveRoom();

    final room = Room();
    await room.connect(
      config.serverUrl,
      config.token,
      roomOptions: RoomOptions(
        adaptiveStream: config.adaptiveStream,
        dynacast: config.dynacast,
      ),
    );

    if (config.role == KliffClientRole.broadcaster) {
      await room.localParticipant?.setMicrophoneEnabled(true);
    }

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

  /// The active [KliffRoom], or null if not joined.
  KliffRoom? get currentRoom => _currentRoom;

  /// Convenience: mute local microphone in the active room.
  Future<void> muteLocalAudio(bool muted) async {
    await _currentRoom?.setMicrophoneEnabled(!muted);
  }

  /// Convenience: mute local camera in the active room.
  Future<void> muteLocalVideo(bool muted) async {
    await _currentRoom?.setCameraEnabled(!muted);
  }

  /// Convenience: switch camera in the active room.
  Future<void> switchCamera() async {
    await _currentRoom?.switchCamera();
  }

  /// Clean up everything — call from your app dispose/lifecycle end.
  Future<void> dispose() async {
    await leaveRoom();
  }
}
