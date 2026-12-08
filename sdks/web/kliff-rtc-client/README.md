# @kliff/rtc-client

Web SDK for Kliff RTC — add live video, audio and screen sharing to your web app in minutes.

## Install

```sh
npm install @kliff/rtc-client livekit-client
```

## Quick start (vanilla JS/TS)

```ts
import { KliffRoom } from "@kliff/rtc-client";

// 1. Get a token from YOUR backend (never from the browser directly)
const { token, server_url } = await fetch("/api/join", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ room_name: "my-room", role: "guest", display_name: "Alice" }),
}).then(r => r.json());

// 2. Connect
const room = new KliffRoom();
await room.connect({ token, server_url, expires_at: "" });

// 3. Listen for participants
room.on("participantJoined", p => console.log("joined:", p.identity));
room.on("participantLeft",   identity => console.log("left:", identity));

// 4. Controls
await room.setCameraEnabled(true);
await room.setMicrophoneEnabled(true);
await room.startScreenShare();

// 5. Leave
await room.disconnect();
```

## React hooks

```tsx
import { useKliffRoom } from "@kliff/rtc-client/react";

function VideoCall() {
  const { state, connect, disconnect, setCameraEnabled, setMicrophoneEnabled } = useKliffRoom();

  async function join() {
    const { token, server_url } = await fetch("/api/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room_name: "my-room", role: "host", display_name: "Me" }),
    }).then(r => r.json());

    await connect({ token, server_url, expires_at: "" });
  }

  return (
    <div>
      <p>Status: {state.connectionState}</p>
      <p>Participants: {state.participants.length}</p>
      <button onClick={join}>Join</button>
      <button onClick={disconnect}>Leave</button>
      <button onClick={() => setCameraEnabled(true)}>Camera On</button>
      <button onClick={() => setMicrophoneEnabled(false)}>Mute</button>
    </div>
  );
}
```

## Hooks reference

| Hook | Returns | Description |
|------|---------|-------------|
| `useKliffRoom()` | `{ state, connect, disconnect, setCameraEnabled, setMicrophoneEnabled, startScreenShare, stopScreenShare }` | Full room controller |
| `useKliffRoomState(room)` | `KliffRoomState` | Subscribe to room state on a `KliffRoom` instance |
| `useKliffParticipant(room, identity)` | `KliffParticipant \| null` | Subscribe to a single participant |

## Roles

| Role | Publish | Subscribe | Notes |
|------|---------|-----------|-------|
| `host` | ✅ | ✅ | Full control |
| `co_host` | ✅ | ✅ | Same as host |
| `moderator` | ✅ | ✅ | + room admin actions |
| `guest` | ✅ | ✅ | Participant |
| `viewer` | ❌ | ✅ | Watch only |

## Backend integration

Your backend creates sessions and issues tokens — the browser only receives the token:

```
Browser ──POST /api/join──▶ Your backend
                                  │
                          POST /api/v1/sessions       (control-api)
                          POST /api/v1/sessions/:id/token
                                  │
                          ◀── { token, server_url }
                                  │
Browser ◀──────────────── { token, server_url }
     │
     └── KliffRoom.connect({ token, server_url })
```

**Never** expose `KLIFF_APP_KEY` or `KLIFF_APP_SECRET` in frontend code or public bundles.

## Rendering video

```tsx
function ParticipantTile({ participant }: { participant: KliffParticipant }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current && participant.tracks.camera) {
      videoRef.current.srcObject = new MediaStream([participant.tracks.camera]);
    }
  }, [participant.tracks.camera]);

  return <video ref={videoRef} autoPlay playsInline muted={participant.isLocal} />;
}
```

## KliffRoomState

```ts
type KliffRoomState = {
  connectionState: "disconnected" | "connecting" | "connected" | "reconnecting" | "failed";
  participants: KliffParticipant[];
  localParticipant: KliffParticipant | null;
  activeSpeakers: string[];   // identities of currently speaking participants
  roomName: string | null;
};
```

## KliffParticipant

```ts
type KliffParticipant = {
  identity: string;
  name: string | null;
  isLocal: boolean;
  isPublisher: boolean;
  isSpeaking: boolean;
  metadata: string | null;
  tracks: {
    camera?: MediaStreamTrack | null;
    microphone?: MediaStreamTrack | null;
    screenShare?: MediaStreamTrack | null;
  };
};
```
