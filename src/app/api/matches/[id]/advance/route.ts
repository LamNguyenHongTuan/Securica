import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceRateLimit } from '@/lib/security/ratelimit';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import { advanceRoundIfReadyOrExpired } from '@/lib/server/match-engine';
import { prisma } from '@/lib/server/prisma';
import { broadcastRoomEvent } from '@/lib/server/realtime';
import { runSerializableTx } from '@/lib/server/rooms';
import { AdvanceMatchRequestSchema } from '@/types/game';

const MatchIdParamSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const rate = await enforceRateLimit('matchSubmit', session.userId);
  if (!rate.success) {
    return jsonError(429, 'RATE_LIMITED', 'Too many advance requests. Please slow down.');
  }

  const { id } = await context.params;
  const validParam = MatchIdParamSchema.safeParse(id);
  if (!validParam.success) {
    return jsonError(400, 'INVALID_MATCH_ID', 'Invalid match identifier.');
  }

  const parsed = await parseStrictJsonBody(request, AdvanceMatchRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  if (parsed.data.matchId !== id) {
    return jsonError(400, 'MATCH_ID_MISMATCH', 'Route match ID does not match payload.');
  }

  const membership = await prisma.match.findUnique({
    where: { id },
    select: {
      id: true,
      room: {
        select: {
          players: {
            where: { userId: session.userId },
            select: { userId: true },
          },
        },
      },
    },
  });

  if (!membership) {
    return jsonError(404, 'MATCH_NOT_FOUND', 'Match not found.');
  }

  if (membership.room.players.length === 0) {
    return jsonError(403, 'FORBIDDEN_ROOM_ACCESS', 'Only active room members can advance rounds.');
  }

  const result = await runSerializableTx(async (tx) => {
    return advanceRoundIfReadyOrExpired(tx, id);
  });

  if (result.roomCode) {
    for (const event of result.events) {
      await broadcastRoomEvent(result.roomCode, event);
    }
  }

  return NextResponse.json(
    {
      advanced: result.advanced,
      events: result.events,
    },
    { status: 200 }
  );
}
