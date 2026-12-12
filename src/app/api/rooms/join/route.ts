import { NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/security/ratelimit';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import { broadcastRoomEvent } from '@/lib/server/realtime';
import {
  AlreadyInActiveMatchError,
  buildRoomSnapshot,
  countActiveRoomsAndPlayers,
  expireInactiveRooms,
  leaveOtherWaitingRoomsOrRejectActiveMatch,
  ROOM_INACTIVITY_TTL_MS,
  runSerializableTx,
} from '@/lib/server/rooms';
import { JoinRoomRequestSchema, PLATFORM_LIMITS } from '@/types/game';

class JoinError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const rate = await enforceRateLimit('joinRoom', session.userId);
  if (!rate.success) {
    return jsonError(429, 'RATE_LIMITED', 'Too many join attempts. Please slow down.');
  }

  const parsed = await parseStrictJsonBody(request, JoinRoomRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { code } = parsed.data;

  try {
    const { snapshot, shouldBroadcast, leftRooms } = await runSerializableTx(async (tx) => {
      await expireInactiveRooms(tx);

      const room = await tx.room.findFirst({
        where: {
          code,
          status: { in: ['WAITING', 'IN_PROGRESS'] },
          expiresAt: { gt: new Date() },
        },
        select: {
          id: true,
          status: true,
          maxPlayers: true,
          players: {
            select: { userId: true },
          },
        },
      });

      if (!room) {
        throw new JoinError(404, 'ROOM_NOT_FOUND', 'Room not found or expired.');
      }

      const leftWaitingRooms = await leaveOtherWaitingRoomsOrRejectActiveMatch(
        tx,
        session.userId,
        room.id
      );

      const alreadyMember = room.players.some((p) => p.userId === session.userId);
      if (!alreadyMember) {
        if (room.status !== 'WAITING') {
          throw new JoinError(409, 'MATCH_IN_PROGRESS', 'Match has already started in this room.');
        }

        const roomCap = Math.min(room.maxPlayers, PLATFORM_LIMITS.MAX_PLAYERS_PER_ROOM);
        if (room.players.length >= roomCap) {
          throw new JoinError(409, 'ROOM_FULL', 'This room already has 4 players.');
        }

        const { activePlayers } = await countActiveRoomsAndPlayers(tx);
        if (activePlayers >= PLATFORM_LIMITS.MAX_CONCURRENT_USERS) {
          throw new JoinError(503, 'SERVER_FULL', 'Server player capacity (40) is full.');
        }

        await tx.roomPlayer.create({
          data: {
            roomId: room.id,
            userId: session.userId,
            isReady: true,
          },
        });
      }

      await tx.room.update({
        where: { id: room.id },
        data: { expiresAt: new Date(Date.now() + ROOM_INACTIVITY_TTL_MS) },
      });

      const updatedSnapshot = await buildRoomSnapshot(room.id, session.userId, tx);
      return {
        snapshot: updatedSnapshot,
        shouldBroadcast: !alreadyMember,
        leftRooms: leftWaitingRooms,
      };
    });

    for (const left of leftRooms) {
      await broadcastRoomEvent(left.code, {
        type: 'room_state',
        players: left.snapshot.players,
        status: left.snapshot.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'WAITING',
      });
    }

    if (snapshot && shouldBroadcast) {
      await broadcastRoomEvent(code, {
        type: 'room_state',
        players: snapshot.players,
        status: snapshot.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'WAITING',
      });
    }

    return NextResponse.json({ room: snapshot }, { status: 200 });
  } catch (error) {
    if (error instanceof AlreadyInActiveMatchError) {
      return jsonError(409, 'ALREADY_IN_ACTIVE_MATCH', error.message);
    }
    if (error instanceof JoinError) {
      return jsonError(error.status, error.code, error.message);
    }
    return jsonError(500, 'ROOM_JOIN_FAILED', 'Could not join room.');
  }
}
