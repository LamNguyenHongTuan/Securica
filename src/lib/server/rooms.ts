import 'server-only';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/server/prisma';
import { PLATFORM_LIMITS, type RoomPlayerSummary } from '@/types/game';

export const ROOM_INACTIVITY_TTL_MS = 15 * 60 * 1000;

export type PrismaTx = Prisma.TransactionClient;

export interface RoomSnapshot {
  id: string;
  code: string;
  status: 'WAITING' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED';
  hostUserId: string;
  maxPlayers: number;
  expiresAt: string;
  players: RoomPlayerSummary[];
}

export async function runSerializableTx<T>(fn: (tx: PrismaTx) => Promise<T>): Promise<T> {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      const isSerializationConflict =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
      if (isSerializationConflict && attempt < maxAttempts) {
        continue;
      }
      throw error;
    }
  }
  throw new Error('Transaction retries exhausted');
}

export async function expireInactiveRooms(tx: PrismaTx = prisma): Promise<void> {
  await tx.room.updateMany({
    where: {
      status: { in: ['WAITING', 'IN_PROGRESS'] },
      expiresAt: { lte: new Date() },
    },
    data: {
      status: 'EXPIRED',
    },
  });
}

export async function generateUniqueActiveRoomCode(tx: PrismaTx): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = String(crypto.randomInt(1000, 10000));
    const conflict = await tx.room.findFirst({
      where: {
        code: candidate,
        status: { in: ['WAITING', 'IN_PROGRESS'] },
      },
      select: { id: true },
    });
    if (!conflict) {
      return candidate;
    }
  }
  throw new Error('Unable to allocate a unique 4-digit room code');
}

export async function countActiveRoomsAndPlayers(
  tx: PrismaTx
): Promise<{ activeRooms: number; activePlayers: number }> {
  const now = new Date();
  const [activeRooms, activePlayers] = await Promise.all([
    tx.room.count({
      where: {
        status: { in: ['WAITING', 'IN_PROGRESS'] },
        expiresAt: { gt: now },
      },
    }),
    tx.roomPlayer.count({
      where: {
        room: {
          status: { in: ['WAITING', 'IN_PROGRESS'] },
          expiresAt: { gt: now },
        },
      },
    }),
  ]);

  return { activeRooms, activePlayers };
}

export async function findActiveMemberRoom(
  roomCode: string,
  userId: string,
  tx: PrismaTx = prisma
): Promise<{ roomId: string; hostUserId: string; status: 'WAITING' | 'IN_PROGRESS' } | null> {
  const now = new Date();
  const membership = await tx.roomPlayer.findFirst({
    where: {
      userId,
      room: {
        code: roomCode,
        status: { in: ['WAITING', 'IN_PROGRESS'] },
        expiresAt: { gt: now },
      },
    },
    select: {
      room: {
        select: {
          id: true,
          hostUserId: true,
          status: true,
        },
      },
    },
  });

  if (!membership) {
    return null;
  }

  const { status } = membership.room;
  if (status !== 'WAITING' && status !== 'IN_PROGRESS') {
    return null;
  }

  return {
    roomId: membership.room.id,
    hostUserId: membership.room.hostUserId,
    status,
  };
}

export async function buildRoomSnapshot(roomId: string, tx: PrismaTx = prisma): Promise<RoomSnapshot | null> {
  const room = await tx.room.findUnique({
    where: { id: roomId },
    select: {
      id: true,
      code: true,
      status: true,
      hostUserId: true,
      maxPlayers: true,
      expiresAt: true,
      players: {
        orderBy: { joinedAt: 'asc' },
        select: {
          userId: true,
          isReady: true,
          user: {
            select: {
              username: true,
            },
          },
        },
      },
      matches: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          submissions: {
            select: {
              userId: true,
              awardedScore: true,
            },
          },
        },
      },
    },
  });

  if (!room) {
    return null;
  }

  const scoreByUser = new Map<string, number>();
  const latestMatch = room.matches[0];
  if (latestMatch) {
    for (const sub of latestMatch.submissions) {
      scoreByUser.set(sub.userId, (scoreByUser.get(sub.userId) ?? 0) + sub.awardedScore);
    }
  }

  const players: RoomPlayerSummary[] = room.players.map((p) => ({
    userId: p.userId,
    username: p.user.username,
    isHost: p.userId === room.hostUserId,
    isReady: p.isReady,
    score: scoreByUser.get(p.userId) ?? 0,
  }));

  return {
    id: room.id,
    code: room.code,
    status: room.status,
    hostUserId: room.hostUserId,
    maxPlayers: Math.min(room.maxPlayers, PLATFORM_LIMITS.MAX_PLAYERS_PER_ROOM),
    expiresAt: room.expiresAt.toISOString(),
    players,
  };
}
