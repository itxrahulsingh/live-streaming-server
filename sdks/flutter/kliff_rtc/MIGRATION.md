# Agora → Kliff RTC migration guide

## 1. Add the package

In your app's `pubspec.yaml`:

```yaml
dependencies:
  kliff_rtc:
    path: ../kliff_rtc   # or git/pub path once published
```

Remove `agora_rtc_engine` from dependencies.

## 2. Replace engine init

**Agora:**
```dart
final engine = createAgoraRtcEngine();
await engine.initialize(RtcEngineContext(appId: 'YOUR_APP_ID'));
```

**Kliff:**
```dart
final engine = KliffRtcEngine();
// No app ID in Flutter — your backend holds the credential.
```

## 3. Replace joinChannel

**Agora:**
```dart
await engine.joinChannel(
  token: token,
  channelId: 'my-channel',
  uid: 0,
  options: const ChannelMediaOptions(clientRoleType: ClientRoleType.clientRoleBroadcaster),
);
```

**Kliff:**
```dart
// token + serverUrl come from your authenticated backend, never hardcoded.
final room = await engine.joinRoom(KliffRoomConfig(
  serverUrl: serverUrl,  // from backend
  token: token,          // from backend
  roomId: 'my-channel',
  identity: currentUserId,
  role: KliffClientRole.broadcaster,
));
```

## 4. Replace event handlers

**Agora:**
```dart
engine.registerEventHandler(RtcEngineEventHandler(
  onUserJoined: (conn, uid, elapsed) { ... },
  onUserOffline: (conn, uid, reason) { ... },
  onConnectionStateChanged: (conn, state, reason) { ... },
));
```

**Kliff:**
```dart
room.events.listen((event) {
  switch (event) {
    case KliffParticipantJoined(:final participant): ...
    case KliffParticipantLeft(:final participant): ...
    case KliffConnectionStateChanged(:final state): ...
    case KliffRoomEnded(:final reason): ...
    case KliffActiveSpeakersChanged(:final speakers): ...
    case KliffUserMuteStateChanged(:final participant, :final audioMuted): ...
    default: break;
  }
});
```

## 5. Replace mute controls

| Agora | Kliff |
|---|---|
| `engine.muteLocalAudioStream(true)` | `engine.muteLocalAudio(true)` |
| `engine.muteLocalVideoStream(true)` | `engine.muteLocalVideo(true)` |
| `engine.switchCamera()` | `engine.switchCamera()` |
| `engine.leaveChannel()` | `engine.leaveRoom()` |

## 6. Replace video rendering

Agora uses `AgoraVideoView`. LiveKit uses `VideoTrackRenderer`.

```dart
// Get the video track from a participant:
final track = room.liveKitRoom.remoteParticipants[identity]
    ?.videoTrackPublications.firstOrNull?.track as RemoteVideoTrack?;

if (track != null) {
  VideoTrackRenderer(track);
}

// Local preview:
final localTrack = room.liveKitRoom.localParticipant
    ?.videoTrackPublications.firstOrNull?.track as LocalVideoTrack?;

if (localTrack != null) {
  VideoTrackRenderer(localTrack);
}
```

## 7. Backend token flow

Your Flutter app must **never** call the Kliff RTC Control API directly.

The correct flow is:
```
Flutter app
  → POST /api/rtc/join  (your Laravel backend, authenticated)
  ← { server_url, token, room_id, session_id }

Flutter app
  → KliffRtcEngine.joinRoom(config)   (connects directly to LiveKit)
```

The Laravel backend calls:
```
POST /sessions  (Kliff RTC Control API, server-to-server)
Body: { app_id, room_type, external_room_id, host_user_id }
Response: { token, server_url, livekit_room_name, session_id }
```

## 8. Android permissions

```xml
<!-- AndroidManifest.xml -->
<uses-permission android:name="android.permission.CAMERA"/>
<uses-permission android:name="android.permission.RECORD_AUDIO"/>
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS"/>
<uses-permission android:name="android.permission.INTERNET"/>
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
```

Request at runtime with `permission_handler` before calling `joinRoom`.

## 9. iOS permissions

```xml
<!-- Info.plist -->
<key>NSCameraUsageDescription</key>
<string>Camera needed for video calls</string>
<key>NSMicrophoneUsageDescription</key>
<string>Microphone needed for voice calls</string>
```

## 10. What stays the same

- Your existing room UI (gifts, comments, PK scoring) — no changes needed
- Laravel business backend — no changes
- User authentication flow — no changes
- Wallet and transaction logic — no changes

Only the media connection layer (Agora SDK calls) is replaced.
