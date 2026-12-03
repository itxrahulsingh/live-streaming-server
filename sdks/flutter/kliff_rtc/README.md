# kliff_rtc

Official Flutter SDK for the **Kliff RTC** platform.

Supports Android, iOS, Web, macOS, Windows, and Linux.

## Installation

```yaml
dependencies:
  kliff_rtc: ^1.0.0
```

## Quick start

```dart
import 'package:kliff_rtc/kliff_rtc.dart';

// 1. Initialize once at app startup (native platforms only)
void main() {
  KliffRtcEngine.initialize();
  runApp(const MyApp());
}

// 2. In your call screen
final engine = KliffRtcEngine();

// 3. Fetch a token bundle from your backend
final client = KliffTokenClient(
  baseUrl: 'https://api.yourapp.com',
  appCredential: 'kliff_live_YOUR_CREDENTIAL',
);
final bundle = await client.createSession(
  externalRoomId: 'room-${callId}',
  roomType: KliffRoomType.groupCall,
  hostUserId: currentUser.id,
  identity: currentUser.id,
  role: KliffRole.host,
);

// 4. Join the room
final room = await engine.joinRoom(KliffRoomConfig(
  bundle: bundle,
  identity: currentUser.id,
  displayName: currentUser.name,
  role: KliffRole.host,
  roomType: KliffRoomType.groupCall,
));

// 5. Listen for events
room.events.listen((event) {
  switch (event) {
    case KliffParticipantJoined(:final participant):
      print('${participant.name} joined');
    case KliffParticipantLeft(:final participant):
      print('${participant.name} left');
    case KliffMuteStateChanged(:final participant, :final micMuted):
      print('${participant.name} mic muted: $micMuted');
    case KliffConnectionStateChanged(:final state):
      print('Connection: $state');
    case KliffRoomEnded():
      // navigate back
      break;
    default:
      break;
  }
});

// 6. Render video
KliffVideoView(participant: room.localParticipant, mirror: true)
KliffVideoView(participant: remoteParticipant)

// 7. Leave
await engine.leaveRoom();
```

## Room types

| Type | Value | Description |
|------|-------|-------------|
| `KliffRoomType.oneToOne` | `one_to_one` | Private two-person call |
| `KliffRoomType.groupCall` | `group_call` | Multi-party video + audio |
| `KliffRoomType.voiceRoom` | `voice_room` | Audio only |
| `KliffRoomType.pkBattle` | `pk_battle` | Two hosts side-by-side |
| `KliffRoomType.broadcast` | `broadcast` | Host streams to many viewers |

## Roles

| Role | Publishes | Notes |
|------|-----------|-------|
| `KliffRole.host` | ✅ | First to join; can moderate |
| `KliffRole.coHost` | ✅ | PK battle second streamer |
| `KliffRole.guest` | ✅ | Regular participant |
| `KliffRole.viewer` | ❌ | Receive-only |
| `KliffRole.moderator` | ✅ | Can kick/mute others |

## Platform permissions

### Android — `android/app/src/main/AndroidManifest.xml`
```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.INTERNET" />
```

### iOS — `ios/Runner/Info.plist`
```xml
<key>NSCameraUsageDescription</key>
<string>Camera is used for video calls</string>
<key>NSMicrophoneUsageDescription</key>
<string>Microphone is used for voice calls</string>
```
