import { NextResponse } from 'next/server';
import { enforceRateLimit, hashRequestIpForRateLimit } from '@/lib/security/ratelimit';
import { getAuthenticatedSession } from '@/lib/security/session';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import {
  buildRoomSnapshot,
  countActiveRoomsAndPlayers,
  expireInactiveRooms,
  generateUniqueActiveRoomCode,
  ROOM_INACTIVITY_TTL_MS,
  runSerializableTx,
} from '@/lib/server/rooms';
import { CreateRoomRequestSchema, PLATFORM_LIMITS } from '@/types/game';

class CapacityError extends Error {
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

  const hashedIp = hashRequestIpForRateLimit(request.headers);
  const rate = await enforceRateLimit('createRoom', `${session.userId}:${hashedIp}`);
  if (!rate.success) {
    return jsonError(429, 'RATE_LIMITED', 'Too many room creation requests. Please wait.');
  }

  const parsed = await parseStrictJsonBody(request, CreateRoomRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken);
  if (!turnstile.success) {
    return jsonError(403, 'TURNSTILE_FAILED', 'Human verification failed. Please retry.');
  }

  try {
    const result = await runSerializableTx(async (tx) => {
      await expireInactiveRooms(tx);

      const { activeRooms, activePlayers } = await countActiveRoomsAndPlayers(tx);
      if (activeRooms >= PLATFORM_LIMITS.MAX_ACTIVE_ROOMS) {
        throw new CapacityError(503, 'MAX_ROOMS_REACHED', 'All 10 game rooms are currently busy.');
      }
      if (activePlayers >= PLATFORM_LIMITS.MAX_CONCURRENT_USERS) {
        throw new CapacityError(503, 'SERVER_FULL', 'Server player capacity (40) is full.');
      }

      const code = await generateUniqueActiveRoomCode(tx);
      const expiresAt = new Date(Date.now() + ROOM_INACTIVITY_TTL_MS);

      const createdRoom = await tx.room.create({
        data: {
          code,
          hostUserId: session.userId,
          status: 'WAITING',
          maxPlayers: PLATFORM_LIMITS.MAX_PLAYERS_PER_ROOM,
          expiresAt,
          players: {
            create: {
              userId: session.userId,
              isReady: true,
            },
          },
        },
        select: { id: true, code: true },
      });

      const snapshot = await buildRoomSnapshot(createdRoom.id, tx);
      return { roomId: createdRoom.id, code: createdRoom.code, room: snapshot };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof CapacityError) {
      return jsonError(error.status, error.code, error.message);
    }
    return jsonError(500, 'ROOM_CREATE_FAILED', 'Could not create room.');
  }
}
