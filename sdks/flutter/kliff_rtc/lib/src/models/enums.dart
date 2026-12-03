// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

/// Participant role — determines publish permissions, enforced server-side.
enum KliffRole {
  /// Publishes audio + video. Receives everything.
  host,
  /// Publishes alongside the host (PK battle second streamer).
  coHost,
  /// Publishes audio + video. Same grants as host without moderation rights.
  guest,
  /// Receive-only. Cannot publish.
  viewer,
  /// Publishes + can kick/mute others.
  moderator,
}

/// Whether this participant can publish (derived from role).
extension KliffRoleX on KliffRole {
  bool get canPublish => this != KliffRole.viewer;
  String get apiValue => switch (this) {
        KliffRole.host => 'host',
        KliffRole.coHost => 'co_host',
        KliffRole.guest => 'guest',
        KliffRole.viewer => 'viewer',
        KliffRole.moderator => 'moderator',
      };
}

/// Room call type — maps to the platform's room_type field.
enum KliffRoomType {
  oneToOne,
  groupCall,
  voiceRoom,
  pkBattle,
  broadcast;

  String get apiValue => switch (this) {
        KliffRoomType.oneToOne => 'one_to_one',
        KliffRoomType.groupCall => 'group_call',
        KliffRoomType.voiceRoom => 'voice_room',
        KliffRoomType.pkBattle => 'pk_battle',
        KliffRoomType.broadcast => 'broadcast',
      };
}

/// Connection state.
enum KliffConnectionState {
  disconnected,
  connecting,
  connected,
  reconnecting,
  failed,
}

/// Camera position.
enum KliffCameraPosition { front, back }

/// Audio output routing.
enum KliffAudioRoute { speakerphone, earpiece, headset, bluetooth }

/// Connection quality level.
enum KliffConnectionQuality { excellent, good, poor, lost, unknown }
