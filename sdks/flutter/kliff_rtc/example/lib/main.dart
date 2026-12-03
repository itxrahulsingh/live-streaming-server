// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Full example: group call with video grid, PK battle layout, voice room.

import 'package:flutter/material.dart';
import 'package:kliff_rtc/kliff_rtc.dart';

void main() {
  KliffRtcEngine.initialize(); // native only — no-op on web
  runApp(const KliffExampleApp());
}

class KliffExampleApp extends StatelessWidget {
  const KliffExampleApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'Kliff RTC Example',
        theme: ThemeData.dark(),
        home: const JoinScreen(),
      );
}

// ── Join screen ──────────────────────────────────────────────────────────────

class JoinScreen extends StatefulWidget {
  const JoinScreen({super.key});
  @override
  State<JoinScreen> createState() => _JoinScreenState();
}

class _JoinScreenState extends State<JoinScreen> {
  final _roomIdCtrl = TextEditingController(text: 'room-001');
  final _identityCtrl = TextEditingController(text: 'user-${DateTime.now().millisecondsSinceEpoch % 1000}');
  KliffRoomType _roomType = KliffRoomType.groupCall;
  KliffRole _role = KliffRole.host;
  bool _loading = false;
  String? _error;

  // Replace with your backend URL
  static const _backendUrl = 'https://api.yourapp.com';
  static const _appCredential = 'kliff_live_YOUR_CREDENTIAL';

  Future<void> _join() async {
    setState(() { _loading = true; _error = null; });
    try {
      final client = KliffTokenClient(
        baseUrl: _backendUrl,
        appCredential: _appCredential,
      );
      final bundle = await client.createSession(
        externalRoomId: _roomIdCtrl.text.trim(),
        roomType: _roomType,
        hostUserId: _identityCtrl.text.trim(),
        identity: _identityCtrl.text.trim(),
        role: _role,
      );
      client.dispose();

      if (!mounted) return;
      Navigator.push(context, MaterialPageRoute(
        builder: (_) => RoomScreen(
          bundle: bundle,
          identity: _identityCtrl.text.trim(),
          role: _role,
          roomType: _roomType,
        ),
      ));
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Kliff RTC')),
        body: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            TextField(controller: _roomIdCtrl, decoration: const InputDecoration(labelText: 'Room ID')),
            const SizedBox(height: 12),
            TextField(controller: _identityCtrl, decoration: const InputDecoration(labelText: 'Your Identity')),
            const SizedBox(height: 20),
            DropdownButtonFormField<KliffRoomType>(
              value: _roomType,
              decoration: const InputDecoration(labelText: 'Room Type'),
              items: KliffRoomType.values.map((t) => DropdownMenuItem(value: t, child: Text(t.name))).toList(),
              onChanged: (v) => setState(() => _roomType = v!),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<KliffRole>(
              value: _role,
              decoration: const InputDecoration(labelText: 'Role'),
              items: KliffRole.values.map((r) => DropdownMenuItem(value: r, child: Text(r.name))).toList(),
              onChanged: (v) => setState(() => _role = v!),
            ),
            const SizedBox(height: 24),
            if (_error != null) ...[
              Text(_error!, style: const TextStyle(color: Colors.red)),
              const SizedBox(height: 12),
            ],
            ElevatedButton(
              onPressed: _loading ? null : _join,
              child: _loading ? const CircularProgressIndicator() : const Text('Join Room'),
            ),
          ]),
        ),
      );
}

// ── Room screen ──────────────────────────────────────────────────────────────

class RoomScreen extends StatefulWidget {
  final KliffTokenBundle bundle;
  final String identity;
  final KliffRole role;
  final KliffRoomType roomType;

  const RoomScreen({
    super.key,
    required this.bundle,
    required this.identity,
    required this.role,
    required this.roomType,
  });

  @override
  State<RoomScreen> createState() => _RoomScreenState();
}

class _RoomScreenState extends State<RoomScreen> {
  final _engine = KliffRtcEngine();
  KliffRoom? _room;
  List<KliffParticipant> _participants = [];
  bool _micOn = true;
  bool _camOn = true;
  String _status = 'Connecting…';
  StreamSubscription<KliffRoomEvent>? _sub;

  @override
  void initState() {
    super.initState();
    _connect();
  }

  Future<void> _connect() async {
    try {
      final room = await _engine.joinRoom(KliffRoomConfig(
        bundle: widget.bundle,
        identity: widget.identity,
        role: widget.role,
        roomType: widget.roomType,
      ));

      _sub = room.events.listen(_onEvent);
      setState(() {
        _room = room;
        _status = 'Connected';
        _participants = room.allParticipants;
      });
    } catch (e) {
      setState(() => _status = 'Error: $e');
    }
  }

  void _onEvent(KliffRoomEvent event) {
    if (!mounted) return;
    switch (event) {
      case KliffParticipantJoined(:final participant):
        setState(() => _participants = [..._participants, participant]);
      case KliffParticipantLeft(:final participant):
        setState(() => _participants = _participants.where((p) => p.identity != participant.identity).toList());
      case KliffConnectionStateChanged(:final state):
        setState(() => _status = state.name);
      case KliffRoomEnded():
        Navigator.pop(context);
      default:
        break;
    }
  }

  Future<void> _leave() async {
    await _sub?.cancel();
    await _engine.dispose();
    if (mounted) Navigator.pop(context);
  }

  Widget _buildGrid() {
    if (_participants.isEmpty) {
      return const Center(child: Text('Waiting for participants…'));
    }

    // PK battle: exactly 2 columns side by side
    if (widget.roomType == KliffRoomType.pkBattle) {
      return Row(
        children: _participants.take(2).map((p) => Expanded(
          child: _ParticipantTile(participant: p, isLocal: p.identity == widget.identity),
        )).toList(),
      );
    }

    // Everything else: responsive grid
    return GridView.builder(
      gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
        maxCrossAxisExtent: 300,
        childAspectRatio: 9 / 16,
        crossAxisSpacing: 4,
        mainAxisSpacing: 4,
      ),
      itemCount: _participants.length,
      itemBuilder: (_, i) {
        final p = _participants[i];
        return _ParticipantTile(participant: p, isLocal: p.identity == widget.identity);
      },
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.black,
        body: SafeArea(
          child: Column(children: [
            // Status bar
            Container(
              color: Colors.black87,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(children: [
                const Icon(Icons.circle, size: 8, color: Colors.green),
                const SizedBox(width: 6),
                Text(_status, style: const TextStyle(color: Colors.white70, fontSize: 12)),
                const Spacer(),
                Text('${_participants.length} participant${_participants.length != 1 ? 's' : ''}',
                    style: const TextStyle(color: Colors.white54, fontSize: 12)),
              ]),
            ),
            // Video grid
            Expanded(child: _buildGrid()),
            // Controls
            _ControlBar(
              micOn: _micOn,
              camOn: _camOn,
              onMicToggle: () async {
                await _engine.setMicrophoneEnabled(!_micOn);
                setState(() => _micOn = !_micOn);
              },
              onCamToggle: () async {
                await _engine.setCameraEnabled(!_camOn);
                setState(() => _camOn = !_camOn);
              },
              onFlipCamera: () => _engine.switchCamera(),
              onLeave: _leave,
            ),
          ]),
        ),
      );
}

// ── Participant tile ──────────────────────────────────────────────────────────

class _ParticipantTile extends StatelessWidget {
  final KliffParticipant participant;
  final bool isLocal;

  const _ParticipantTile({required this.participant, required this.isLocal});

  @override
  Widget build(BuildContext context) => Stack(children: [
        KliffVideoView(
          participant: participant,
          mirror: isLocal,
          fit: KliffVideoFit.cover,
        ),
        // Name tag
        Positioned(
          bottom: 8,
          left: 8,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: Colors.black54,
              borderRadius: BorderRadius.circular(4),
            ),
            child: Text(
              '${participant.name}${isLocal ? ' (You)' : ''}',
              style: const TextStyle(color: Colors.white, fontSize: 11),
            ),
          ),
        ),
        // Mute indicators
        if (participant.isMicMuted)
          const Positioned(top: 8, right: 8, child: Icon(Icons.mic_off, color: Colors.red, size: 16)),
      ]);
}

// ── Control bar ───────────────────────────────────────────────────────────────

class _ControlBar extends StatelessWidget {
  final bool micOn;
  final bool camOn;
  final VoidCallback onMicToggle;
  final VoidCallback onCamToggle;
  final VoidCallback onFlipCamera;
  final VoidCallback onLeave;

  const _ControlBar({
    required this.micOn, required this.camOn,
    required this.onMicToggle, required this.onCamToggle,
    required this.onFlipCamera, required this.onLeave,
  });

  @override
  Widget build(BuildContext context) => Container(
        color: const Color(0xFF0D1117),
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
          _Btn(icon: micOn ? Icons.mic : Icons.mic_off, label: micOn ? 'Mute' : 'Unmute', onTap: onMicToggle, active: micOn),
          _Btn(icon: camOn ? Icons.videocam : Icons.videocam_off, label: camOn ? 'Cam off' : 'Cam on', onTap: onCamToggle, active: camOn),
          _Btn(icon: Icons.flip_camera_ios, label: 'Flip', onTap: onFlipCamera),
          _Btn(icon: Icons.call_end, label: 'Leave', onTap: onLeave, danger: true),
        ]),
      );
}

class _Btn extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool active;
  final bool danger;

  const _Btn({required this.icon, required this.label, required this.onTap, this.active = true, this.danger = false});

  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: onTap,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          CircleAvatar(
            radius: 24,
            backgroundColor: danger ? Colors.red : (active ? Colors.white12 : Colors.red.withOpacity(0.3)),
            child: Icon(icon, color: Colors.white, size: 20),
          ),
          const SizedBox(height: 4),
          Text(label, style: const TextStyle(color: Colors.white54, fontSize: 10)),
        ]),
      );
}
