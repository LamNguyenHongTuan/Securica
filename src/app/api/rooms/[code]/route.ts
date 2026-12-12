import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError } from '@/lib/server/http';
import { broadcastRoomEvent } from '@/lib/server/realtime';
import {
  buildRoomSnapshot,
  expireInactiveRooms,
  findActiveMemberRoom,
  ROOM_INACTIVITY_TTL_MS,
  runSerializableTx,
} from '@/lib/server/rooms';
import { JoinRoomRequestSchema } from '@/types/game';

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
  const membership = await findActiveMemberRoom(code, session.userId);
  if (!membership) {
    return jsonError(403, 'FORBIDDEN_ROOM_ACCESS', 'You are not a member of this room.');
  }

  const snapshot = await buildRoomSnapshot(membership.roomId);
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

  const snapshot = await runSerializableTx(async (tx) => {
    await expireInactiveRooms(tx);
    const membership = await findActiveMemberRoom(code, session.userId, tx);
    if (!membership) {
      return null;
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
      return null;
    }

    const nextHost = remaining[0]?.userId;
    await tx.room.update({
      where: { id: membership.roomId },
      data: {
        ...(membership.hostUserId === session.userId && nextHost ? { hostUserId: nextHost } : {}),
        expiresAt: new Date(Date.now() + ROOM_INACTIVITY_TTL_MS),
      },
    });

    return buildRoomSnapshot(membership.roomId, tx);
  });

  if (snapshot) {
    await broadcastRoomEvent(code, {
      type: 'room_state',
      players: snapshot.players,
      status: snapshot.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'WAITING',
    });
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
