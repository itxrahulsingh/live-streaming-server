// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'package:flutter/material.dart';
import 'package:livekit_client/livekit_client.dart';
import '../models/participant.dart';

/// How a video track fills its view bounds.
enum KliffVideoFit {
  /// Fills the bounds, cropping if needed (default).
  cover,
  /// Fits entirely within bounds, letterboxing if needed.
  contain,
}

/// Renders a participant's video track.
///
/// Automatically shows an avatar placeholder when the camera is off.
/// Rebuilds when the participant's track changes.
///
/// ```dart
/// KliffVideoView(participant: participant)
/// ```
class KliffVideoView extends StatefulWidget {
  final KliffParticipant participant;

  /// Fit mode — cover fills the box, contain letterboxes.
  final KliffVideoFit fit;

  /// Widget shown when camera is off (defaults to an avatar circle).
  final Widget? placeholder;

  /// Mirror local video (front camera looks natural when mirrored).
  final bool mirror;

  const KliffVideoView({
    super.key,
    required this.participant,
    this.fit = KliffVideoFit.cover,
    this.placeholder,
    this.mirror = false,
  });

  @override
  State<KliffVideoView> createState() => _KliffVideoViewState();
}

class _KliffVideoViewState extends State<KliffVideoView> {
  VideoTrack? _track;

  @override
  void initState() {
    super.initState();
    _updateTrack();
    widget.participant.internalParticipant.addListener(_updateTrack);
  }

  @override
  void didUpdateWidget(KliffVideoView old) {
    super.didUpdateWidget(old);
    if (old.participant != widget.participant) {
      old.participant.internalParticipant.removeListener(_updateTrack);
      widget.participant.internalParticipant.addListener(_updateTrack);
      _updateTrack();
    }
  }

  @override
  void dispose() {
    widget.participant.internalParticipant.removeListener(_updateTrack);
    super.dispose();
  }

  void _updateTrack() {
    final track = widget.participant.videoTrack;
    if (track != _track) setState(() => _track = track);
  }

  @override
  Widget build(BuildContext context) {
    final track = _track;
    if (track == null || widget.participant.isCameraOff) {
      return widget.placeholder ??
          _AvatarPlaceholder(name: widget.participant.name);
    }

    final lvFit = widget.fit == KliffVideoFit.cover
        ? RTCVideoViewObjectFit.RTCVideoViewObjectFitCover
        : RTCVideoViewObjectFit.RTCVideoViewObjectFitContain;
    Widget view = VideoTrackRenderer(track, fit: lvFit);
    if (widget.mirror) {
      view = Transform(
        alignment: Alignment.center,
        transform: Matrix4.identity()..scale(-1.0, 1.0, 1.0),
        child: view,
      );
    }
    return view;
  }
}

class _AvatarPlaceholder extends StatelessWidget {
  final String name;
  const _AvatarPlaceholder({required this.name});

  @override
  Widget build(BuildContext context) {
    final initial = name.isNotEmpty ? name[0].toUpperCase() : '?';
    return Container(
      color: const Color(0xFF1A1F2E),
      child: Center(
        child: CircleAvatar(
          radius: 36,
          backgroundColor: const Color(0xFF3B6EEA),
          child: Text(initial, style: const TextStyle(fontSize: 28, color: Colors.white, fontWeight: FontWeight.bold)),
        ),
      ),
    );
  }
}
