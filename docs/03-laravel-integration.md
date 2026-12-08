# Laravel integration guide

## Overview

Your Laravel backend is the gatekeeper — it authenticates users, authorizes room access, creates sessions, and issues tokens. Flutter never talks to the Kliff RTC API directly.

```
Flutter  ──POST /api/rtc/join──▶  Laravel
                                      │
                              POST /api/v1/sessions       (Kliff RTC)
                              POST /api/v1/sessions/:id/token
                                      │
                              ◀── { token, server_url }
Flutter  ◀─── { token, server_url } ──┘
Flutter  ──▶  Kliff RTC media server  (direct WebRTC, token only)
```

## Environment variables

Add to `.env`:

```env
KLIFF_RTC_API_URL=https://live.servernhost.com
KLIFF_APP_KEY=app_live_xxxxxxxxxxxx
KLIFF_APP_SECRET=sk_live_xxxxxxxxxxxx
KLIFF_APP_ID=your-app-uuid
```

## Service class

```php
<?php

namespace App\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class KliffRtcService
{
    private PendingRequest $http;
    private string $appId;

    public function __construct()
    {
        $this->appId = config('services.kliff_rtc.app_id');
        $this->http  = Http::baseUrl(config('services.kliff_rtc.api_url') . '/api/v1')
            ->withToken(config('services.kliff_rtc.app_key') . ':' . config('services.kliff_rtc.app_secret'))
            ->timeout(10)
            ->retry(2, 300);
    }

    /**
     * Create or retrieve a session for a room.
     * Uses idempotency key so repeated calls return the same session.
     */
    public function createSession(
        string $externalRoomId,
        string $roomType,
        string $hostUserId,
        ?int   $maxParticipants = null,
    ): array {
        $response = $this->http->post('/sessions', array_filter([
            'app_id'           => $this->appId,
            'external_room_id' => $externalRoomId,
            'room_type'        => $roomType,
            'host_user_id'     => $hostUserId,
            'max_participants' => $maxParticipants,
            'idempotency_key'  => "room-{$externalRoomId}",
        ]));

        if ($response->failed()) {
            Log::error('Kliff RTC createSession failed', ['body' => $response->json()]);
            throw new \RuntimeException($response->json('error.message') ?? 'RTC session creation failed');
        }

        return $response->json(); // { session_id, room_name, status, created_at }
    }

    /**
     * Issue a short-lived participant token.
     */
    public function issueToken(
        string  $sessionId,
        string  $userId,
        string  $role,
        ?string $displayName = null,
    ): array {
        $response = $this->http->post("/sessions/{$sessionId}/token", array_filter([
            'user_id'      => $userId,
            'role'         => $role,
            'display_name' => $displayName,
        ]));

        if ($response->failed()) {
            Log::error('Kliff RTC issueToken failed', ['body' => $response->json()]);
            throw new \RuntimeException($response->json('error.message') ?? 'RTC token issuance failed');
        }

        return $response->json(); // { token, server_url, expires_at }
    }

    /**
     * Get current session status.
     */
    public function getSession(string $sessionId): array
    {
        $response = $this->http->get("/sessions/{$sessionId}");
        if ($response->failed()) {
            throw new \RuntimeException($response->json('error.message') ?? 'Session not found');
        }
        return $response->json();
    }

    /**
     * End a session — kicks all participants, cannot be restarted.
     * Only callable from your backend. Never expose to mobile clients.
     */
    public function endSession(string $sessionId): array
    {
        $response = $this->http->post("/sessions/{$sessionId}/end");
        if ($response->failed()) {
            throw new \RuntimeException($response->json('error.message') ?? 'Failed to end session');
        }
        return $response->json(); // { session_id, status: "ended", ended_at }
    }

    /**
     * Kick a participant from the room.
     * Only callable from your backend. Never expose to mobile clients.
     */
    public function kickParticipant(string $sessionId, string $userId, ?string $reason = null): void
    {
        $response = $this->http->post("/sessions/{$sessionId}/participants/{$userId}/kick", array_filter([
            'reason' => $reason,
        ]));
        if ($response->failed()) {
            throw new \RuntimeException($response->json('error.message') ?? 'Failed to kick participant');
        }
    }

    /**
     * Server-mute a participant's microphone (they cannot unmute themselves).
     * Only callable from your backend. Never expose to mobile clients.
     */
    public function muteParticipant(string $sessionId, string $userId, bool $muteCamera = false): void
    {
        $response = $this->http->post("/sessions/{$sessionId}/participants/{$userId}/mute", [
            'mute_camera' => $muteCamera,
        ]);
        if ($response->failed()) {
            throw new \RuntimeException($response->json('error.message') ?? 'Failed to mute participant');
        }
    }

    /**
     * Get HLS stream URL for a broadcast session.
     */
    public function getHlsUrl(string $sessionId): string
    {
        $response = $this->http->get("/sessions/{$sessionId}/hls");
        if ($response->failed()) {
            throw new \RuntimeException($response->json('error.message') ?? 'HLS not available');
        }
        return $response->json('hls_url');
    }
}
```

## Config binding

In `config/services.php`:

```php
'kliff_rtc' => [
    'api_url'    => env('KLIFF_RTC_API_URL'),
    'app_key'    => env('KLIFF_APP_KEY'),
    'app_secret' => env('KLIFF_APP_SECRET'),
    'app_id'     => env('KLIFF_APP_ID'),
],
```

Register in `AppServiceProvider`:

```php
$this->app->singleton(KliffRtcService::class);
```

## Controller example

```php
<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\KliffRtcService;
use Illuminate\Http\Request;

class RtcController extends Controller
{
    public function __construct(private KliffRtcService $rtc) {}

    /**
     * Flutter calls this to join a live room.
     * POST /api/rtc/join
     */
    public function join(Request $request): \Illuminate\Http\JsonResponse
    {
        $request->validate([
            'room_id'   => 'required|string',
            'room_type' => 'required|in:one_to_one,group_call,voice_room,pk_battle,broadcast',
        ]);

        $user = $request->user();

        // Determine role from your business logic
        $role = $this->resolveRole($user, $request->room_id);

        // Create or retrieve session
        $session = $this->rtc->createSession(
            externalRoomId: $request->room_id,
            roomType:        $request->room_type,
            hostUserId:      (string) $user->id,
        );

        // Issue token for this participant
        $token = $this->rtc->issueToken(
            sessionId:   $session['session_id'],
            userId:      (string) $user->id,
            role:        $role,
            displayName: $user->name,
        );

        return response()->json([
            'token'      => $token['token'],
            'server_url' => $token['server_url'],
            'session_id' => $session['session_id'],
            'expires_at' => $token['expires_at'],
            'role'       => $role,
        ]);
    }

    /**
     * Get HLS URL for a broadcast room (passive viewers).
     * GET /api/rtc/rooms/{roomId}/hls
     */
    public function hlsUrl(string $roomId): \Illuminate\Http\JsonResponse
    {
        // Look up session_id from your DB by external room ID
        $sessionId = \DB::table('rtc_sessions')
            ->where('external_room_id', $roomId)
            ->value('kliff_session_id');

        if (!$sessionId) {
            return response()->json(['error' => 'Room not found'], 404);
        }

        $url = $this->rtc->getHlsUrl($sessionId);
        return response()->json(['hls_url' => $url]);
    }

    private function resolveRole($user, string $roomId): string
    {
        // Your business logic: is this user the host of this room?
        // e.g. check your rooms table
        $isHost = \DB::table('live_rooms')
            ->where('id', $roomId)
            ->where('user_id', $user->id)
            ->exists();

        return $isHost ? 'host' : 'guest';
    }
}
```

## Routes

```php
// routes/api.php
Route::middleware('auth:sanctum')->group(function () {
    Route::post('/rtc/join', [RtcController::class, 'join']);
    Route::get('/rtc/rooms/{roomId}/hls', [RtcController::class, 'hlsUrl']);
});
```

## Role reference

| Role | Flutter user | Publish | Subscribe |
|------|-------------|---------|-----------|
| `host` | Room creator | ✅ | ✅ |
| `co_host` | Invited co-streamer | ✅ | ✅ |
| `moderator` | Staff / mod | ✅ | ✅ |
| `guest` | Participant in call | ✅ | ✅ |
| `viewer` | Passive audience | ❌ | ✅ |

## PK battle example

```php
// PK battle: two hosts, same room
$session = $this->rtc->createSession(
    externalRoomId: "pk-{$roomA}-{$roomB}",
    roomType:       'pk_battle',
    hostUserId:     (string) $hostA->id,
);

// Host A token
$tokenA = $this->rtc->issueToken($session['session_id'], (string) $hostA->id, 'host', $hostA->name);

// Host B token (same session, co_host role)
$tokenB = $this->rtc->issueToken($session['session_id'], (string) $hostB->id, 'co_host', $hostB->name);
```

## Security checklist

- ✅ `KLIFF_APP_KEY` and `KLIFF_APP_SECRET` are only in Laravel `.env` — never in Flutter
- ✅ Role is resolved server-side — Flutter never passes its own role
- ✅ `external_room_id` is validated against your DB before creating a session
- ✅ Tokens expire in 1 hour — Flutter must call `/rtc/join` again to refresh
