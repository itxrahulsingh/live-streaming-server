# Flutter integration guide

## Overview

Your Flutter app gets a **short-lived token** from your Laravel backend. It never talks to the Kliff RTC API directly and never holds API credentials.

```
Flutter ──▶ Laravel backend ──▶ POST /api/v1/sessions
                             ──▶ POST /api/v1/sessions/:id/token
                             ◀── { token, server_url }
Flutter ◀── { token, server_url }
Flutter ──▶ Kliff RTC media server (using token)
```

## Dependency

Add the Kliff RTC Flutter SDK to `pubspec.yaml`:

```yaml
dependencies:
  kliff_rtc: ^1.0.0
```

If a first-party Dart SDK is not yet published, use the underlying transport package directly — the package name is intentionally omitted from this doc since it may change. Ask your platform team for the current pinned version.

## Connecting to a session

```dart
import 'package:kliff_rtc/kliff_rtc.dart';

Future<KliffRoom> joinSession({
  required String serverUrl,
  required String token,
}) async {
  final room = KliffRoom();
  await room.connect(
    serverUrl: serverUrl,
    token: token,
    options: const KliffRoomOptions(
      adaptiveStream: true,
      dynacast: true,
    ),
  );
  return room;
}
```

## Obtaining a token from Laravel

Call your own backend — never call the Kliff RTC API from Flutter:

```dart
Future<KliffTokenBundle> fetchToken({
  required String roomId,
  required String userId,
  required String role,
}) async {
  final res = await http.post(
    Uri.parse('https://your-laravel-app.com/api/rtc/token'),
    headers: {'Authorization': 'Bearer ${await getAuthToken()}'},
    body: jsonEncode({'room_id': roomId, 'user_id': userId, 'role': role}),
  );
  final json = jsonDecode(res.body);
  return KliffTokenBundle(
    token: json['token'],
    serverUrl: json['server_url'],
  );
}
```

## Roles

| Role | Can publish | Can subscribe | Notes |
|------|-------------|---------------|-------|
| `host` | ✅ | ✅ | Session owner |
| `co_host` | ✅ | ✅ | Same as host |
| `moderator` | ✅ | ✅ | + kick/mute others |
| `guest` | ✅ | ✅ | Regular participant |
| `viewer` | ❌ | ✅ | Watch-only (broadcast audience) |

## Replacing Agora concepts

| Agora | Kliff RTC |
|-------|-----------|
| App ID + token | `server_url` + `token` from your backend |
| `joinChannel(token, channel, uid)` | `room.connect(serverUrl, token)` |
| `leaveChannel()` | `room.disconnect()` |
| Publish camera/mic | `room.localParticipant.setCameraEnabled(true)` |
| Remote user callbacks | Participant join/leave events |
| Mute/unmute | `room.localParticipant.setMicrophoneEnabled(false)` |
| Channel profile broadcast | `room_type: "broadcast"` + `role: "viewer"` for audience |
| PK battle | `room_type: "pk_battle"`, two hosts join same room |

## Required Flutter implementation

- Handle Android/iOS camera and microphone permissions before connecting.
- Handle app foreground/background and audio route changes.
- Implement reconnect UI for `reconnecting` and `failed` states.
- Manage subscription for multi-guest rooms (subscribe only to visible tiles).
- Test: Bluetooth headset, wired headset, speaker, earpiece, call interruptions.
- Preserve existing room UI: gifts, comments, wallet, PK scoring — these are independent of the RTC layer.

## Security rules

- Never put `KLIFF_APP_KEY` or `KLIFF_APP_SECRET` in the Flutter app or its build outputs.
- Never let Flutter choose its own role — always enforce roles server-side in Laravel.
- Never pass raw room names from client to the token endpoint without server-side validation.
- Tokens are single-use scoped to one room and expire in 1 hour.
