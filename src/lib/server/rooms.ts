import 'server-only';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/server/prisma';
import {
  PLATFORM_LIMITS,
  type ActiveMatchSnapshot,
  type BadgeId,
  type ClientRoundPayload,
  type MatchRoundState,
  type RoomPlayerSummary,
  type RoomSnapshot,
  type StoredMatchRound,
} from '@/types/game';

export const ROOM_INACTIVITY_TTL_MS = 15 * 60 * 1000;

export type PrismaTx = Prisma.TransactionClient;

export class AlreadyInActiveMatchError extends Error {
  constructor() {
    super('You are already playing in an active match.');
  }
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

/**
 * Enforces single-active-room membership per player:
 * - Throws AlreadyInActiveMatchError (409) if the user belongs to another IN_PROGRESS room.
 * - Automatically removes them from any other WAITING rooms so one user cannot occupy multiple slots.
 */
export async function leaveOtherWaitingRoomsOrRejectActiveMatch(
  tx: PrismaTx,
  userId: string,
  excludeRoomId?: string
): Promise<Array<{ code: string; snapshot: RoomSnapshot }>> {
  const now = new Date();
  const memberships = await tx.roomPlayer.findMany({
    where: {
      userId,
      ...(excludeRoomId ? { roomId: { not: excludeRoomId } } : {}),
      room: {
        status: { in: ['WAITING', 'IN_PROGRESS'] },
        expiresAt: { gt: now },
      },
    },
    select: {
      roomId: true,
      room: {
        select: {
          code: true,
          status: true,
          hostUserId: true,
        },
      },
    },
  });

  if (memberships.some((m) => m.room.status === 'IN_PROGRESS')) {
    throw new AlreadyInActiveMatchError();
  }

  const updatedWaitingRooms: Array<{ code: string; snapshot: RoomSnapshot }> = [];

  for (const membership of memberships) {
    await tx.roomPlayer.delete({
      where: {
        roomId_userId: {
          roomId: membership.roomId,
          userId,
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
      continue;
    }

    const nextHost = remaining[0]?.userId;
    await tx.room.update({
      where: { id: membership.roomId },
      data: {
        ...(membership.room.hostUserId === userId && nextHost ? { hostUserId: nextHost } : {}),
        expiresAt: new Date(Date.now() + ROOM_INACTIVITY_TTL_MS),
      },
    });

    const snapshot = await buildRoomSnapshot(membership.roomId, nextHost ?? userId, tx);
    if (snapshot) {
      updatedWaitingRooms.push({ code: membership.room.code, snapshot });
    }
  }

  return updatedWaitingRooms;
}

export async function findActiveMemberRoom(
  roomCode: string,
  userId: string,
  tx: PrismaTx = prisma,
  options?: { includeCompleted?: boolean }
): Promise<{ roomId: string; hostUserId: string; status: 'WAITING' | 'IN_PROGRESS' | 'COMPLETED' } | null> {
  const now = new Date();
  const allowedStatuses: Array<'WAITING' | 'IN_PROGRESS' | 'COMPLETED'> = options?.includeCompleted
    ? ['WAITING', 'IN_PROGRESS', 'COMPLETED']
    : ['WAITING', 'IN_PROGRESS'];

  const membership = await tx.roomPlayer.findFirst({
    where: {
      userId,
      room: {
        code: roomCode,
        status: { in: allowedStatuses },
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
  if (status !== 'WAITING' && status !== 'IN_PROGRESS' && status !== 'COMPLETED') {
    return null;
  }

  return {
    roomId: membership.room.id,
    hostUserId: membership.room.hostUserId,
    status,
  };
}

export async function buildRoomSnapshot(
  roomId: string,
  currentUserId: string,
  tx: PrismaTx = prisma
): Promise<RoomSnapshot | null> {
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
          id: true,
          status: true,
          currentRound: true,
          roundsData: true,
          roundState: true,
          roundExpiresAt: true,
          submissions: {
            select: {
              roundIndex: true,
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
  let activeMatch: ActiveMatchSnapshot | null = null;

  if (latestMatch) {
    for (const sub of latestMatch.submissions) {
      scoreByUser.set(sub.userId, (scoreByUser.get(sub.userId) ?? 0) + sub.awardedScore);
    }

    const storedRounds = latestMatch.roundsData as unknown as StoredMatchRound[];
    const roundState = (latestMatch.roundState ?? {}) as MatchRoundState;
    const currentStored = storedRounds[latestMatch.currentRound];
    let sanitizedRound: ClientRoundPayload | null = null;

    if (latestMatch.status === 'ACTIVE' && currentStored) {
      // Strictly expose only clientPayload (never groundTruth).
      sanitizedRound =
        currentStored.clientPayload.minigameId === 'cyber-boss-rush' &&
        roundState.bossHpPercent !== undefined
          ? { ...currentStored.clientPayload, bossHpPercent: roundState.bossHpPercent }
          : currentStored.clientPayload;
    }

    activeMatch = {
      matchId: latestMatch.id,
      totalRounds: storedRounds.length,
      currentRoundIndex: latestMatch.currentRound,
      round: sanitizedRound,
      roundExpiresAt: latestMatch.roundExpiresAt ? latestMatch.roundExpiresAt.toISOString() : null,
      ...(roundState.bossHpPercent !== undefined ? { bossHpPercent: roundState.bossHpPercent } : {}),
      submittedByCurrentUser: latestMatch.submissions.some(
        (s) => s.roundIndex === latestMatch.currentRound && s.userId === currentUserId
      ),
      status: latestMatch.status,
    };
  }

  let finalBadges: BadgeId[] = [];
  if (room.status === 'COMPLETED' && currentUserId) {
    const userBadges = await tx.userBadge.findMany({
      where: { userId: currentUserId },
      select: { badgeId: true },
    });
    finalBadges = userBadges.map((b) => b.badgeId as BadgeId);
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
    activeMatch,
    finalBadges,
  };
}
