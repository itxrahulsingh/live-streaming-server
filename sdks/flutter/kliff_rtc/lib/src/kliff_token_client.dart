// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'models/room_config.dart';
import 'models/enums.dart';

/// HTTP client for the Kliff RTC Control API.
///
/// Use this in your app's service layer to fetch a [KliffTokenBundle]
/// before calling [KliffRtcEngine.joinRoom]. Pass only the credential
/// that belongs to your app — never the platform API key or secret.
///
/// ```dart
/// final client = KliffTokenClient(
///   baseUrl: 'https://api.yourapp.com',   // your backend, not the control API directly
///   appCredential: 'kliff_live_xxxx',
/// );
/// final bundle = await client.createSession(
///   externalRoomId: 'room-${widget.callId}',
///   roomType: KliffRoomType.groupCall,
///   hostUserId: currentUser.id,
///   identity: currentUser.id,
///   role: KliffRole.host,
/// );
/// ```
class KliffTokenClient {
  final String baseUrl;
  final String appCredential;
  final http.Client _http;

  KliffTokenClient({
    required this.baseUrl,
    required this.appCredential,
    http.Client? httpClient,
  }) : _http = httpClient ?? http.Client();

  Map<String, String> get _headers => {
        'Authorization': 'Bearer $appCredential',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      };

  /// Create a session and issue a token in a single call.
  ///
  /// Returns a [KliffTokenBundle] ready for [KliffRoomConfig].
  Future<KliffTokenBundle> createSession({
    required String externalRoomId,
    required KliffRoomType roomType,
    required String hostUserId,
    required String identity,
    KliffRole role = KliffRole.guest,
    String? displayName,
    int? maxParticipants,
    String? idempotencyKey,
  }) async {
    // Step 1: Create session
    final sessionResp = await _http.post(
      Uri.parse('$baseUrl/api/v1/sessions'),
      headers: _headers,
      body: jsonEncode({
        'external_room_id': externalRoomId,
        'room_type': roomType.apiValue,
        'host_user_id': hostUserId,
        if (maxParticipants != null) 'max_participants': maxParticipants,
        if (idempotencyKey != null) 'idempotency_key': idempotencyKey,
      }),
    );
    _assertSuccess(sessionResp, 'create session');
    final sessionBody = jsonDecode(sessionResp.body) as Map<String, dynamic>;
    final sessionId = sessionBody['session_id'] as String;

    // Step 2: Issue token
    final tokenResp = await _http.post(
      Uri.parse('$baseUrl/api/v1/sessions/$sessionId/token'),
      headers: _headers,
      body: jsonEncode({
        'identity': identity,
        if (displayName != null) 'display_name': displayName,
        'role': role.apiValue,
      }),
    );
    _assertSuccess(tokenResp, 'issue token');
    final tokenBody = jsonDecode(tokenResp.body) as Map<String, dynamic>;

    return KliffTokenBundle(
      serverUrl: tokenBody['server_url'] as String,
      token: tokenBody['token'] as String,
      sessionId: sessionId,
    );
  }

  void _assertSuccess(http.Response resp, String operation) {
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      String message = 'HTTP ${resp.statusCode}';
      try {
        final body = jsonDecode(resp.body) as Map<String, dynamic>;
        message = (body['error'] as Map?)?['message'] as String? ?? message;
      } catch (_) {}
      throw KliffApiException(operation: operation, statusCode: resp.statusCode, message: message);
    }
  }

  void dispose() => _http.close();
}

/// Thrown when the Kliff RTC API returns an error response.
class KliffApiException implements Exception {
  final String operation;
  final int statusCode;
  final String message;

  const KliffApiException({
    required this.operation,
    required this.statusCode,
    required this.message,
  });

  @override
  String toString() => 'KliffApiException[$statusCode] $operation: $message';
}
