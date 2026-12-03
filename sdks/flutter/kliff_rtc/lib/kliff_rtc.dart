// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
/// Kliff RTC — Flutter SDK.
///
/// Quick start:
/// ```dart
/// import 'package:kliff_rtc/kliff_rtc.dart';
///
/// KliffRtcEngine.initialize();  // native only, once at startup
///
/// final engine = KliffRtcEngine();
/// final room = await engine.joinRoom(KliffRoomConfig(
///   bundle: await myService.getToken(...),
///   identity: userId,
///   role: KliffRole.host,
///   roomType: KliffRoomType.groupCall,
/// ));
/// ```
library kliff_rtc;

export 'src/kliff_rtc_engine.dart';
export 'src/kliff_room.dart';
export 'src/kliff_token_client.dart';
export 'src/models/enums.dart';
export 'src/models/room_config.dart';
export 'src/models/participant.dart';
export 'src/models/room_events.dart';
export 'src/widgets/kliff_video_view.dart';
