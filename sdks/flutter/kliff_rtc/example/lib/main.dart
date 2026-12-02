// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Example showing how to replace Agora with KliffRtcEngine.
// Your backend fetches a session token; Flutter only receives serverUrl + token.

import 'package:flutter/material.dart';
import 'package:kliff_rtc/kliff_rtc.dart';

void main() => runApp(const ExampleApp());

class ExampleApp extends StatelessWidget {
  const ExampleApp({super.key});
  @override
  Widget build(BuildContext context) => const MaterialApp(home: RoomPage());
}

class RoomPage extends StatefulWidget {
  const RoomPage({super.key});
  @override
  State<RoomPage> createState() => _RoomPageState();
}

class _RoomPageState extends State<RoomPage> {
  final _engine = KliffRtcEngine();
  KliffRoom? _room;
  final _participants = <KliffParticipant>[];
  String _status = 'Disconnected';

  @override
  void dispose() {
    _engine.dispose();
    super.dispose();
  }

  Future<void> _join() async {
    // In production your backend returns serverUrl + token for the user.
    // Never hardcode these — fetch from your authenticated backend endpoint.
    const config = KliffRoomConfig(
      serverUrl: 'wss://your-livekit-server.example.com',
      token: 'YOUR_PARTICIPANT_TOKEN_FROM_BACKEND',
      roomId: 'room-001',
      identity: 'user-123',
      role: KliffClientRole.broadcaster,
      roomType: KliffRoomType.groupCall,
    );

    try {
      final room = await _engine.joinRoom(config);
      setState(() {
        _room = room;
        _status = 'Connected';
        _participants.clear();
        _participants.addAll(room.allParticipants);
      });

      room.events.listen((event) {
        if (!mounted) return;
        switch (event) {
          case KliffParticipantJoined(:final participant):
            setState(() => _participants.add(participant));
          case KliffParticipantLeft(:final participant):
            setState(() => _participants.removeWhere((p) => p.identity == participant.identity));
          case KliffConnectionStateChanged(:final state):
            setState(() => _status = state.name);
          case KliffRoomEnded(:final reason):
            setState(() { _room = null; _status = 'Ended: $reason'; _participants.clear(); });
          default:
            break;
        }
      });
    } catch (e) {
      setState(() => _status = 'Error: $e');
    }
  }

  Future<void> _leave() async {
    await _engine.leaveRoom();
    setState(() { _room = null; _status = 'Disconnected'; _participants.clear(); });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Kliff RTC — $_status')),
      body: Column(
        children: [
          Expanded(
            child: ListView.builder(
              itemCount: _participants.length,
              itemBuilder: (_, i) {
                final p = _participants[i];
                return ListTile(
                  title: Text(p.name),
                  subtitle: Text(p.role.name),
                  trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(p.isMuted ? Icons.mic_off : Icons.mic),
                    const SizedBox(width: 8),
                    Icon(p.isVideoMuted ? Icons.videocam_off : Icons.videocam),
                  ]),
                );
              },
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                if (_room == null)
                  ElevatedButton(onPressed: _join, child: const Text('Join'))
                else ...[
                  ElevatedButton(onPressed: () => _engine.muteLocalAudio(true), child: const Text('Mute')),
                  ElevatedButton(onPressed: () => _engine.switchCamera(), child: const Text('Flip')),
                  ElevatedButton(onPressed: _leave, child: const Text('Leave')),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
