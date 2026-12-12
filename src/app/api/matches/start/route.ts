import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/security/ratelimit';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import { buildMatchRounds, selectMatchMinigames } from '@/lib/server/match-engine';
import { broadcastRoomEvent } from '@/lib/server/realtime';
import {
  expireInactiveRooms,
  ROOM_INACTIVITY_TTL_MS,
  runSerializableTx,
} from '@/lib/server/rooms';
import { StartMatchRequestSchema } from '@/types/game';

class StartMatchError extends Error {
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

  const rate = await enforceRateLimit('matchStart', session.userId);
  if (!rate.success) {
    return jsonError(429, 'RATE_LIMITED', 'Too many match start requests. Please wait.');
  }

  const parsed = await parseStrictJsonBody(request, StartMatchRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { roomCode, bossFinaleMode } = parsed.data;

  try {
    const started = await runSerializableTx(async (tx) => {
      await expireInactiveRooms(tx);

      const room = await tx.room.findFirst({
        where: {
          code: roomCode,
          status: { in: ['WAITING', 'IN_PROGRESS'] },
          expiresAt: { gt: new Date() },
        },
        select: {
          id: true,
          code: true,
          hostUserId: true,
          status: true,
          players: {
            select: { userId: true },
          },
        },
      });

      if (!room) {
        throw new StartMatchError(404, 'ROOM_NOT_FOUND', 'Room not found or expired.');
      }

      if (room.hostUserId !== session.userId) {
        throw new StartMatchError(403, 'HOST_ONLY', 'Only the room host can start the match.');
      }

      if (room.status !== 'WAITING') {
        throw new StartMatchError(409, 'MATCH_ALREADY_STARTED', 'A match is already active in this room.');
      }

      const selectedGames = selectMatchMinigames(bossFinaleMode ?? true);
      const { rounds, initialState } = await buildMatchRounds(tx, selectedGames);
      const firstRound = rounds[0];
      if (!firstRound) {
        throw new StartMatchError(500, 'NO_ROUNDS_GENERATED', 'No active minigames available.');
      }

      const now = new Date();
      const roundExpiresAt = new Date(now.getTime() + firstRound.clientPayload.durationSeconds * 1000);

      const match = await tx.match.create({
        data: {
          roomId: room.id,
          selectedGames: selectedGames.map((g) => g.id) as unknown as Prisma.InputJsonValue,
          roundsData: rounds as unknown as Prisma.InputJsonValue,
          roundState: initialState as unknown as Prisma.InputJsonValue,
          currentRound: 0,
          roundStartedAt: now,
          roundExpiresAt,
          status: 'ACTIVE',
        },
        select: { id: true },
      });

      await tx.room.update({
        where: { id: room.id },
        data: {
          status: 'IN_PROGRESS',
          expiresAt: new Date(Date.now() + ROOM_INACTIVITY_TTL_MS),
        },
      });

      return {
        matchId: match.id,
        totalRounds: rounds.length,
        round: firstRound.clientPayload,
        roundExpiresAt: roundExpiresAt.toISOString(),
      };
    });

    await broadcastRoomEvent(roomCode, {
      type: 'round_start',
      matchId: started.matchId,
      round: started.round,
      roundExpiresAt: started.roundExpiresAt,
    });

    return NextResponse.json(started, { status: 200 });
  } catch (error) {
    if (error instanceof StartMatchError) {
      return jsonError(error.status, error.code, error.message);
    }
    return jsonError(500, 'MATCH_START_FAILED', 'Could not start match.');
  }
}
