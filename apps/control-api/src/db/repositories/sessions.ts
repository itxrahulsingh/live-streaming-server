// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import type { Pool } from "pg";

export type SessionStatus = "pending" | "active" | "ended" | "error";
export type RoomType = "one_to_one" | "group_call" | "voice_room" | "pk_battle" | "broadcast";

export type Session = {
  id: string;
  appId: string;
  externalRoomId: string;
  roomType: RoomType;
  livekitRoomName: string;
  status: SessionStatus;
  hostUserId: string;
  maxParticipants: number | null;
  idempotencyKey: string | null;
  startedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type NewSession = {
  appId: string;
  externalRoomId: string;
  roomType: RoomType;
  livekitRoomName: string;
  hostUserId: string;
  maxParticipants?: number;
  idempotencyKey?: string;
};

function rowToSession(row: Record<string, unknown>): Session {
  return {
    id: row["id"] as string,
    appId: row["app_id"] as string,
    externalRoomId: row["external_room_id"] as string,
    roomType: row["room_type"] as RoomType,
    livekitRoomName: row["livekit_room_name"] as string,
    status: row["status"] as SessionStatus,
    hostUserId: row["host_user_id"] as string,
    maxParticipants: row["max_participants"] as number | null,
    idempotencyKey: row["idempotency_key"] as string | null,
    startedAt: row["started_at"] as Date | null,
    endedAt: row["ended_at"] as Date | null,
    createdAt: row["created_at"] as Date,
    updatedAt: row["updated_at"] as Date,
  };
}

export async function createSession(
  pool: Pool,
  data: NewSession,
): Promise<Session> {
  const result = await pool.query(
    `INSERT INTO sessions
      (app_id, external_room_id, room_type, livekit_room_name, host_user_id, max_participants, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      data.appId,
      data.externalRoomId,
      data.roomType,
      data.livekitRoomName,
      data.hostUserId,
      data.maxParticipants ?? null,
      data.idempotencyKey ?? null,
    ],
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error("Session insert returned no row");
  return rowToSession(row);
}

export async function findSessionById(
  pool: Pool,
  id: string,
): Promise<Session | null> {
  const result = await pool.query("SELECT * FROM sessions WHERE id = $1", [id]);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToSession(row) : null;
}

export async function findSessionByIdempotencyKey(
  pool: Pool,
  appId: string,
  key: string,
): Promise<Session | null> {
  const result = await pool.query(
    "SELECT * FROM sessions WHERE app_id = $1 AND idempotency_key = $2",
    [appId, key],
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToSession(row) : null;
}

export async function updateSessionStatus(
  pool: Pool,
  id: string,
  status: SessionStatus,
  extra?: { startedAt?: Date; endedAt?: Date },
): Promise<void> {
  if (extra?.endedAt) {
    await pool.query(
      "UPDATE sessions SET status = $1, ended_at = $2, updated_at = NOW() WHERE id = $3",
      [status, extra.endedAt, id],
    );
  } else if (extra?.startedAt) {
    await pool.query(
      "UPDATE sessions SET status = $1, started_at = $2, updated_at = NOW() WHERE id = $3",
      [status, extra.startedAt, id],
    );
  } else {
    await pool.query(
      "UPDATE sessions SET status = $1, updated_at = NOW() WHERE id = $2",
      [status, id],
    );
  }
}
