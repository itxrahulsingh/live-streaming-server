// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

/// Mirrors Agora ClientRole so existing switch statements need no change.
enum KliffClientRole {
  /// Can publish audio/video.
  broadcaster,
  /// Receive-only. Maps to LiveKit viewer grant.
  audience,
}

/// Room call type — maps to the platform's room_type field.
enum KliffRoomType {
  oneToOne,
  groupCall,
  voiceRoom,
  pkBattle,
  broadcast,
}

/// Connection state — mirrors AgoraConnectionState values.
enum KliffConnectionState {
  disconnected,
  connecting,
  connected,
  reconnecting,
  failed,
}

/// Camera position — mirrors Agora camera direction.
enum KliffCameraPosition { front, back }

/// Audio routing — mirrors Agora audio output routing.
enum KliffAudioRoute { speakerphone, earpiece, headset, bluetooth }
