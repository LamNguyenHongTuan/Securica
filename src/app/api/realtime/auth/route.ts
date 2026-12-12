import { NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/security/ratelimit';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import { mintShortLivedRealtimeJwt } from '@/lib/server/realtime';
import { expireInactiveRooms, findActiveMemberRoom } from '@/lib/server/rooms';
import { RealtimeAuthRequestSchema } from '@/types/game';

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const rate = await enforceRateLimit('realtimeAuth', session.userId);
  if (!rate.success) {
    return jsonError(429, 'RATE_LIMITED', 'Too many realtime auth requests. Please slow down.');
  }

  const parsed = await parseStrictJsonBody(request, RealtimeAuthRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { roomCode } = parsed.data;
  await expireInactiveRooms();

  const membership = await findActiveMemberRoom(roomCode, session.userId);
  if (!membership) {
    return jsonError(403, 'FORBIDDEN_ROOM_ACCESS', 'Only active room members can access this channel.');
  }

  const jwt = await mintShortLivedRealtimeJwt(session.userId, roomCode);
  return NextResponse.json(
    {
      token: jwt.token,
      topic: jwt.topic,
      expiresAt: jwt.expiresAt,
    },
    { status: 200 }
  );
}
