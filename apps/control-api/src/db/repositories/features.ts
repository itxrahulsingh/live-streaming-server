// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { Pool } from "pg";

export type AppFeatures = {
  egress_enabled: boolean;
  allowed_room_types: string[];
  max_participants: number | null;
  token_ttl_max: number;        // seconds, max 86400
  webhooks_enabled: boolean;
  screen_share_enabled: boolean;
};

export const DEFAULT_FEATURES: AppFeatures = {
  egress_enabled: true,
  allowed_room_types: ["one_to_one", "group_call", "voice_room", "pk_battle", "broadcast"],
  max_participants: null,
  token_ttl_max: 7200,
  webhooks_enabled: true,
  screen_share_enabled: true,
};

export async function getAppFeatures(db: Pool, appId: string): Promise<AppFeatures | null> {
  const result = await db.query(
    "SELECT features FROM applications WHERE id = $1",
    [appId],
  );
  if (result.rows.length === 0) return null;
  const raw = result.rows[0] as { features: Partial<AppFeatures> };
  return { ...DEFAULT_FEATURES, ...raw.features };
}

export async function setAppFeatures(db: Pool, appId: string, features: Partial<AppFeatures>): Promise<AppFeatures | null> {
  // Merge with existing features so a partial PATCH doesn't wipe unmentioned flags.
  const result = await db.query(
    `UPDATE applications
     SET features = features || $1::jsonb, updated_at = NOW()
     WHERE id = $2 AND status != 'revoked'
     RETURNING features`,
    [JSON.stringify(features), appId],
  );
  if (result.rows.length === 0) return null;
  const raw = result.rows[0] as { features: Partial<AppFeatures> };
  return { ...DEFAULT_FEATURES, ...raw.features };
}

// Returns a human-readable error string if the room type is blocked, null if allowed.
export function checkRoomTypeAllowed(features: AppFeatures, roomType: string): string | null {
  if (!features.allowed_room_types.includes(roomType)) {
    return `Room type "${roomType}" is not enabled for this application. Allowed: ${features.allowed_room_types.join(", ")}`;
  }
  return null;
}
