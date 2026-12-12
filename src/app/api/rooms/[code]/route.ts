import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError } from '@/lib/server/http';
import { advanceRoundIfReadyOrExpired } from '@/lib/server/match-engine';
import { broadcastRoomEvent } from '@/lib/server/realtime';
import {
  buildRoomSnapshot,
  expireInactiveRooms,
  findActiveMemberRoom,
  ROOM_INACTIVITY_TTL_MS,
  runSerializableTx,
} from '@/lib/server/rooms';
import { JoinRoomRequestSchema, type RoomRealtimeEvent } from '@/types/game';

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const { code } = await context.params;
  const validCode = JoinRoomRequestSchema.safeParse({ code });
  if (!validCode.success) {
    return jsonError(400, 'INVALID_ROOM_CODE', 'Room code must be 4 digits.');
  }

  await expireInactiveRooms();
  const membership = await findActiveMemberRoom(code, session.userId, undefined, {
    includeCompleted: true,
  });
  if (!membership) {
    return jsonError(403, 'FORBIDDEN_ROOM_ACCESS', 'You are not a member of this room.');
  }

  const snapshot = await buildRoomSnapshot(membership.roomId, session.userId);
  if (!snapshot) {
    return jsonError(404, 'ROOM_NOT_FOUND', 'Room not found.');
  }

  return NextResponse.json({ room: snapshot }, { status: 200 });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const { code } = await context.params;
  const validCode = JoinRoomRequestSchema.safeParse({ code });
  if (!validCode.success) {
    return jsonError(400, 'INVALID_ROOM_CODE', 'Room code must be 4 digits.');
  }

  const outcome = await runSerializableTx(async (tx) => {
    await expireInactiveRooms(tx);
    const membership = await findActiveMemberRoom(code, session.userId, tx);
    if (!membership) {
      return { snapshot: null, matchEvents: [] as RoomRealtimeEvent[] };
    }

    await tx.roomPlayer.delete({
      where: {
        roomId_userId: {
          roomId: membership.roomId,
          userId: session.userId,
        },
      },
    });

    const remaining = await tx.roomPlayer.findMany({
      where: { roomId: membership.roomId },
      orderBy: { joinedAt: 'asc' },
      select: { userId: true },
    });

    if (remaining.length === 0) {
      await tx.room.update({
        where: { id: membership.roomId },
        data: { status: 'EXPIRED' },
      });
      await tx.match.updateMany({
        where: { roomId: membership.roomId, status: 'ACTIVE' },
        data: { status: 'COMPLETED' },
      });
      return { snapshot: null, matchEvents: [] as RoomRealtimeEvent[] };
    }

    const nextHost = remaining[0]?.userId;
    await tx.room.update({
      where: { id: membership.roomId },
      data: {
        ...(membership.hostUserId === session.userId && nextHost ? { hostUserId: nextHost } : {}),
        expiresAt: new Date(Date.now() + ROOM_INACTIVITY_TTL_MS),
      },
    });

    let matchEvents: RoomRealtimeEvent[] = [];
    if (membership.status === 'IN_PROGRESS') {
      const activeMatch = await tx.match.findFirst({
        where: { roomId: membership.roomId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (activeMatch) {
        const advanced = await advanceRoundIfReadyOrExpired(tx, activeMatch.id);
        matchEvents = advanced.events;
      }
    }

    const snapshot = await buildRoomSnapshot(membership.roomId, nextHost ?? session.userId, tx);
    return { snapshot, matchEvents };
  });

  if (outcome.snapshot) {
    await broadcastRoomEvent(code, {
      type: 'room_state',
      players: outcome.snapshot.players,
      status:
        outcome.snapshot.status === 'IN_PROGRESS'
          ? 'IN_PROGRESS'
          : outcome.snapshot.status === 'COMPLETED'
            ? 'COMPLETED'
            : 'WAITING',
    });
  }

  for (const event of outcome.matchEvents) {
    await broadcastRoomEvent(code, event);
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
