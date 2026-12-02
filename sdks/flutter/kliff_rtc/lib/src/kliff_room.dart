// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';
import 'models/participant.dart';
import 'models/room_events.dart';
import 'models/enums.dart';

/// Wraps a LiveKit [Room] with an Agora-compatible surface.
///
/// Obtain an instance via [KliffRtcEngine.joinRoom] — do not construct directly.
class KliffRoom {
  final Room _room;
  final _eventController = StreamController<KliffRoomEvent>.broadcast();
  late final EventsListener<RoomEvent> _listener;

  KliffRoom._(this._room) {
    _listener = _room.createListener();
    _attachListeners();
  }

  // ignore: use_setters_to_change_properties — factory pattern
  static Future<KliffRoom> create(Room room) async {
    return KliffRoom._(room);
  }

  /// Stream of all room events. Listen once per room instance.
  Stream<KliffRoomEvent> get events => _eventController.stream;

  /// All remote participants currently in the room.
  List<KliffParticipant> get remoteParticipants =>
      _room.remoteParticipants.values.map((p) => KliffParticipant(p)).toList();

  /// The local participant.
  KliffParticipant get localParticipant => KliffParticipant(_room.localParticipant!);

  /// All participants including local.
  List<KliffParticipant> get allParticipants => [
        localParticipant,
        ...remoteParticipants,
      ];

  int get participantCount => _room.remoteParticipants.length + 1;

  // ── Media controls ────────────────────────────────────────────────────────

  /// Enable or disable local microphone.
  Future<void> setMicrophoneEnabled(bool enabled) async {
    await _room.localParticipant?.setMicrophoneEnabled(enabled);
  }

  /// Enable or disable local camera.
  Future<void> setCameraEnabled(bool enabled) async {
    await _room.localParticipant?.setCameraEnabled(enabled);
  }

  /// Switch between front and back camera.
  Future<void> switchCamera() async {
    final pub = _room.localParticipant?.videoTrackPublications.firstOrNull;
    if (pub?.track is LocalVideoTrack) {
      final track = pub!.track as LocalVideoTrack;
      await track.switchCamera();
    }
  }

  /// Mute/unmute a remote participant's audio locally (affects this client only).
  void setRemoteAudioMuted(String identity, bool muted) {
    final p = _room.remoteParticipants[identity];
    if (p == null) return;
    for (final pub in p.audioTrackPublications) {
      pub.track?.mediaStreamTrack.enabled = !muted;
    }
  }

  // ── Room controls ─────────────────────────────────────────────────────────

  /// Disconnect and clean up.
  Future<void> disconnect() async {
    await _listener.dispose();
    await _room.disconnect();
    await _eventController.close();
  }

  /// Expose the underlying LiveKit [Room] for advanced operations.
  Room get liveKitRoom => _room;

  // ── Event mapping ─────────────────────────────────────────────────────────

  void _attachListeners() {
    _listener
      ..on<RoomDisconnectedEvent>((e) {
        _eventController.add(KliffConnectionStateChanged(
          KliffConnectionState.disconnected,
          reason: e.reason?.toString(),
        ));
        _eventController.add(KliffRoomEnded(e.reason?.toString() ?? 'disconnected'));
      })
      ..on<RoomReconnectingEvent>((_) {
        _eventController.add(KliffConnectionStateChanged(KliffConnectionState.reconnecting));
      })
      ..on<RoomReconnectedEvent>((_) {
        _eventController.add(KliffConnectionStateChanged(KliffConnectionState.connected));
      })
      ..on<ParticipantConnectedEvent>((e) {
        _eventController.add(KliffParticipantJoined(KliffParticipant(e.participant)));
      })
      ..on<ParticipantDisconnectedEvent>((e) {
        _eventController.add(KliffParticipantLeft(KliffParticipant(e.participant)));
      })
      ..on<ActiveSpeakersChangedEvent>((e) {
        _eventController.add(KliffActiveSpeakersChanged(
          e.speakers.map((p) => KliffParticipant(p)).toList(),
        ));
      })
      ..on<TrackMutedEvent>((e) {
        final participant = KliffParticipant(e.participant);
        _eventController.add(KliffUserMuteStateChanged(
          participant,
          audioMuted: !e.participant.hasAudio,
          videoMuted: !e.participant.hasVideo,
        ));
      })
      ..on<TrackUnmutedEvent>((e) {
        final participant = KliffParticipant(e.participant);
        _eventController.add(KliffUserMuteStateChanged(
          participant,
          audioMuted: !e.participant.hasAudio,
          videoMuted: !e.participant.hasVideo,
        ));
      })
      ..on<TrackSubscribedEvent>((e) {
        if (e.track is RemoteVideoTrack) {
          _eventController.add(KliffRemoteVideoStateChanged(
            KliffParticipant(e.participant),
            enabled: true,
          ));
        }
      })
      ..on<TrackUnsubscribedEvent>((e) {
        if (e.track is RemoteVideoTrack) {
          _eventController.add(KliffRemoteVideoStateChanged(
            KliffParticipant(e.participant),
            enabled: false,
          ));
        }
      });
  }

  @visibleForTesting
  Room get testRoom => _room;
}
