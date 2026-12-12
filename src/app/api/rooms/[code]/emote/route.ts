import { NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/security/ratelimit';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import { prisma } from '@/lib/server/prisma';
import { broadcastRoomEvent } from '@/lib/server/realtime';
import { expireInactiveRooms, findActiveMemberRoom, ROOM_INACTIVITY_TTL_MS } from '@/lib/server/rooms';
import { JoinRoomRequestSchema, SendEmoteRequestSchema } from '@/types/game';

export async function POST(
  request: Request,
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

  const parsed = await parseStrictJsonBody(request, SendEmoteRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  await expireInactiveRooms();
  const membership = await findActiveMemberRoom(code, session.userId);
  if (!membership) {
    return jsonError(403, 'FORBIDDEN_ROOM_ACCESS', 'Only room members can send quick emotes.');
  }

  const rate = await enforceRateLimit('quickEmote', `${session.userId}:${code}`);
  if (!rate.success) {
    return jsonError(429, 'EMOTE_RATE_LIMITED', 'Wait 2 seconds before sending another emote.');
  }

  await prisma.room.update({
    where: { id: membership.roomId },
    data: { expiresAt: new Date(Date.now() + ROOM_INACTIVITY_TTL_MS) },
  });

  await broadcastRoomEvent(code, {
    type: 'emote',
    userId: session.userId,
    username: session.username,
    emoteId: parsed.data.emoteId,
    sentAt: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
