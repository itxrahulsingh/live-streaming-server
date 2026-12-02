# Flutter migration guide

## Dependency
Add the official Flutter client SDK package `livekit_client` after checking the latest compatible release and Flutter/Dart requirements:
`flutter pub add livekit_client`

Official documentation: https://docs.livekit.io/home/quickstarts/flutter/

## Connection concept
The existing backend must authorize the user and obtain a room token from the new RTC Control API. Flutter receives only:
- LiveKit WebSocket URL
- Short-lived participant JWT
- Room/session identifier

Never put LiveKit API key or API secret in Flutter.

## Minimal connection sketch

```dart
import 'package:livekit_client/livekit_client.dart';

Future<Room> connectToRtc({
  required String serverUrl,
  required String token,
}) async {
  final room = Room();
  await room.connect(
    serverUrl,
    token,
    roomOptions: const RoomOptions(
      adaptiveStream: true,
      dynacast: true,
    ),
  );
  return room;
}
```

Check current SDK APIs and permissions for your pinned version; camera/microphone permissions, renderers, lifecycle handling and track publication must be implemented in your existing UI.

## Replace Agora concepts
- Agora channel -> LiveKit Room
- Agora token -> LiveKit access token
- joinChannel -> Room.connect
- leaveChannel -> Room.disconnect
- publish microphone/camera -> publish LocalAudioTrack / LocalVideoTrack
- remote user callbacks -> Participant/Track events
- mute/unmute -> local track mute controls
- audience broadcast -> HLS player path for passive viewers where selected

## Required Flutter work
- Build a media adapter so screens do not depend directly on SDK-specific classes.
- Handle Android/iOS camera and microphone permissions.
- Handle app foreground/background and audio route changes.
- Implement reconnect states and network switching.
- Implement subscription management for multi-guest rooms.
- Test Bluetooth, wired headsets, speaker, earpiece and interruptions.
- Preserve existing room UI, gifts, comments, wallet and PK scoring.
