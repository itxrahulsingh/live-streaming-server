// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';
import 'models/participant.dart';
import 'models/room_events.dart';
import 'models/enums.dart';

/// An active Kliff RTC room session.
///
/// Obtain via [KliffRtcEngine.joinRoom] — do not construct directly.
/// Dispose by calling [disconnect] when the user leaves or the app backgrounds.
class KliffRoom {
  final Room _room;
  final _eventController = StreamController<KliffRoomEvent>.broadcast();
  late final EventsListener<RoomEvent> _listener;
  bool _disposed = false;

  KliffRoom._(this._room) {
    _listener = _room.createListener();
    _attachListeners();
  }

  static Future<KliffRoom> create(Room room) async => KliffRoom._(room);

  // ── Streams & state ───────────────────────────────────────────────────────

  /// Stream of all room events. Use a single listener per room instance.
  Stream<KliffRoomEvent> get events => _eventController.stream;

  /// All remote participants currently in the room.
  List<KliffParticipant> get remoteParticipants =>
      _room.remoteParticipants.values.map(KliffParticipant.new).toList();

  /// The local (self) participant.
  KliffParticipant get localParticipant => KliffParticipant(_room.localParticipant!);

  /// All participants including local.
  List<KliffParticipant> get allParticipants =>
      [localParticipant, ...remoteParticipants];

  /// Total participant count (local + remote).
  int get participantCount => _room.remoteParticipants.length + 1;

  /// Whether the room connection is active.
  bool get isConnected => _room.connectionState == ConnectionState.connected;

  // ── Microphone ────────────────────────────────────────────────────────────

  /// Enable or disable the local microphone.
  Future<void> setMicrophoneEnabled(bool enabled) =>
      _room.localParticipant!.setMicrophoneEnabled(enabled);

  /// Toggle microphone mute.
  Future<void> toggleMicrophone() =>
      setMicrophoneEnabled(_room.localParticipant!.isMicrophoneEnabled() == false);

  // ── Camera ────────────────────────────────────────────────────────────────

  /// Enable or disable the local camera.
  Future<void> setCameraEnabled(bool enabled) =>
      _room.localParticipant!.setCameraEnabled(enabled);

  /// Toggle camera.
  Future<void> toggleCamera() =>
      setCameraEnabled(_room.localParticipant!.isCameraEnabled() == false);

  /// Switch between front and back camera.
  Future<void> switchCamera() async {
    final pub = _room.localParticipant?.videoTrackPublications.firstOrNull;
    final track = pub?.track;
    if (track is LocalVideoTrack) await track.switchCamera();
  }

  // ── Screen share ──────────────────────────────────────────────────────────

  /// Start or stop screen sharing.
  Future<void> setScreenShareEnabled(bool enabled) =>
      _room.localParticipant!.setScreenShareEnabled(enabled);

  // ── Remote participant controls ───────────────────────────────────────────

  /// Locally mute/unmute a remote participant's audio (this client only).
  void setRemoteAudioMuted(String identity, bool muted) {
    final p = _room.remoteParticipants[identity];
    if (p == null) return;
    for (final pub in p.audioTrackPublications) {
      pub.track?.mediaStreamTrack.enabled = !muted;
    }
  }

  // ── Data messages ─────────────────────────────────────────────────────────

  /// Broadcast a UTF-8 message to all participants.
  Future<void> sendMessage(String message, {String? topic}) async {
    await _room.localParticipant?.publishData(
      message.codeUnits,
      reliable: true,
      topic: topic,
    );
  }

  // ── Disconnect ────────────────────────────────────────────────────────────

  /// Disconnect from the room and release all resources.
  Future<void> disconnect() async {
    if (_disposed) return;
    _disposed = true;
    await _listener.dispose();
    await _room.disconnect();
    await _eventController.close();
  }

  /// Internal room access — only for SDK-internal use and testing.
  @visibleForTesting
  Room get internalRoom => _room;

  // ── Event mapping ─────────────────────────────────────────────────────────

  void _emit(KliffRoomEvent event) {
    if (!_disposed) _eventController.add(event);
  }

  void _attachListeners() {
    _listener
      ..on<RoomDisconnectedEvent>((e) {
        _emit(KliffConnectionStateChanged(KliffConnectionState.disconnected, reason: e.reason?.toString()));
        _emit(KliffRoomEnded(e.reason?.toString() ?? 'disconnected'));
      })
      ..on<RoomReconnectingEvent>((_) {
        _emit(KliffConnectionStateChanged(KliffConnectionState.reconnecting));
      })
      ..on<RoomReconnectedEvent>((_) {
        _emit(KliffConnectionStateChanged(KliffConnectionState.connected));
      })
      ..on<ParticipantConnectedEvent>((e) {
        _emit(KliffParticipantJoined(KliffParticipant(e.participant)));
      })
      ..on<ParticipantDisconnectedEvent>((e) {
        _emit(KliffParticipantLeft(KliffParticipant(e.participant)));
      })
      ..on<ActiveSpeakersChangedEvent>((e) {
        _emit(KliffActiveSpeakersChanged(e.speakers.map(KliffParticipant.new).toList()));
      })
      ..on<TrackMutedEvent>((e) {
        _emit(KliffMuteStateChanged(
          KliffParticipant(e.participant),
          micMuted: !e.participant.hasAudio,
          cameraOff: !e.participant.hasVideo,
        ));
      })
      ..on<TrackUnmutedEvent>((e) {
        _emit(KliffMuteStateChanged(
          KliffParticipant(e.participant),
          micMuted: !e.participant.hasAudio,
          cameraOff: !e.participant.hasVideo,
        ));
      })
      ..on<TrackSubscribedEvent>((e) {
        if (e.track is RemoteVideoTrack) {
          _emit(KliffRemoteVideoStateChanged(KliffParticipant(e.participant), enabled: true));
        }
      })
      ..on<TrackUnsubscribedEvent>((e) {
        if (e.track is RemoteVideoTrack) {
          _emit(KliffRemoteVideoStateChanged(KliffParticipant(e.participant), enabled: false));
        }
      })
      ..on<ParticipantConnectionQualityUpdatedEvent>((e) {
        final q = switch (e.connectionQuality) {
          ConnectionQuality.excellent => KliffConnectionQuality.excellent,
          ConnectionQuality.good => KliffConnectionQuality.good,
          ConnectionQuality.poor => KliffConnectionQuality.poor,
          ConnectionQuality.lost => KliffConnectionQuality.lost,
          _ => KliffConnectionQuality.unknown,
        };
        _emit(KliffConnectionQualityChanged(KliffParticipant(e.participant), q));
      });
  }
}
