import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError } from '@/lib/server/http';
import { prisma } from '@/lib/server/prisma';

export async function GET(): Promise<NextResponse> {
  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const badges = await prisma.userBadge.findMany({
    where: { userId: session.userId },
    select: { badgeId: true },
  });

  return NextResponse.json(
    {
      userId: session.userId,
      username: session.username,
      badges: badges.map((b) => b.badgeId),
    },
    { status: 200 }
  );
}
