import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateKidSafeFeedback } from '@/lib/ai/guardrails';
import { enforceRateLimit } from '@/lib/security/ratelimit';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import {
  advanceRoundIfReadyOrExpired,
  evaluateChoiceAgainstGroundTruth,
} from '@/lib/server/match-engine';
import { broadcastRoomEvent } from '@/lib/server/realtime';
import { runSerializableTx } from '@/lib/server/rooms';
import {
  MinigameSubmissionSchema,
  type BadgeId,
  type MatchRoundState,
  type MinigameSubmissionResponse,
  type ServerRoundGroundTruth,
  type StoredMatchRound,
} from '@/types/game';

const MatchIdParamSchema = z.string().uuid();
const ROUND_GRACE_MS = 2000;

class SubmitError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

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
    return jsonError(429, 'RATE_LIMITED', 'Too many match submissions. Please slow down.');
  }

  const { id } = await context.params;
  const validParam = MatchIdParamSchema.safeParse(id);
  if (!validParam.success) {
    return jsonError(400, 'INVALID_MATCH_ID', 'Invalid match identifier.');
  }

  // Strictly rejects any tampered fields (e.g. score, points, isCorrect, badgeId) with 400.
  const parsed = await parseStrictJsonBody(request, MinigameSubmissionSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { matchId, roundIndex, minigameId, choice_id, locale } = parsed.data;
  if (matchId !== id) {
    return jsonError(400, 'MATCH_ID_MISMATCH', 'Route match ID does not match payload.');
  }

  try {
    const outcome = await runSerializableTx(async (tx) => {
      const match = await tx.match.findUnique({
        where: { id: matchId },
        select: {
          id: true,
          roomId: true,
          roundsData: true,
          roundState: true,
          currentRound: true,
          roundStartedAt: true,
          roundExpiresAt: true,
          status: true,
          room: {
            select: {
              id: true,
              code: true,
              hostUserId: true,
              players: {
                orderBy: { joinedAt: 'asc' },
                select: {
                  userId: true,
                  isReady: true,
                  user: { select: { username: true } },
                },
              },
            },
          },
        },
      });

      if (!match) {
        throw new SubmitError(404, 'MATCH_NOT_FOUND', 'Match not found.');
      }

      const isMember = match.room.players.some((p) => p.userId === session.userId);
      if (!isMember) {
        throw new SubmitError(403, 'FORBIDDEN_ROOM_ACCESS', 'You are not a member of this match room.');
      }

      if (match.status !== 'ACTIVE') {
        throw new SubmitError(409, 'MATCH_COMPLETED', 'This match has already ended.');
      }

      if (roundIndex !== match.currentRound) {
        throw new SubmitError(409, 'INVALID_ROUND_INDEX', 'Round is not currently active.');
      }

      const storedRounds = match.roundsData as unknown as StoredMatchRound[];
      const currentRound = storedRounds[roundIndex];
      if (!currentRound || currentRound.minigameId !== minigameId) {
        throw new SubmitError(400, 'MINIGAME_MISMATCH', 'Submitted minigame does not match active round.');
      }

      const now = new Date();
      if (!match.roundStartedAt || !match.roundExpiresAt) {
        throw new SubmitError(409, 'ROUND_NOT_STARTED', 'Round timer has not started.');
      }

      if (now.getTime() > match.roundExpiresAt.getTime() + ROUND_GRACE_MS) {
        throw new SubmitError(409, 'ROUND_EXPIRED', 'Time is up for this round.');
      }

      const existingSubmission = await tx.matchSubmission.findUnique({
        where: {
          matchId_roundIndex_userId: {
            matchId,
            roundIndex,
            userId: session.userId,
          },
        },
        select: { id: true },
      });

      if (existingSubmission) {
        throw new SubmitError(409, 'DUPLICATE_SUBMISSION', 'You already submitted for this round.');
      }

      const durationSeconds = currentRound.clientPayload.durationSeconds;
      const durationMs = durationSeconds * 1000;
      const serverElapsedMs = Math.max(
        0,
        Math.min(durationMs, now.getTime() - match.roundStartedAt.getTime())
      );

      const currentRoundState = ((match.roundState ?? {}) as MatchRoundState) || {};
      const evaluated = evaluateChoiceAgainstGroundTruth({
        groundTruth: currentRound.groundTruth,
        choiceId: choice_id,
        serverElapsedMs,
        durationSeconds,
        currentRoundState,
      });

      await tx.matchSubmission.create({
        data: {
          matchId,
          roundIndex,
          userId: session.userId,
          choiceId: choice_id,
          serverElapsedMs,
          awardedScore: evaluated.awardedScore,
        },
      });

      const unlockedBadges: BadgeId[] = [];
      if (evaluated.earnedBadge) {
        await tx.userBadge.upsert({
          where: {
            userId_badgeId: {
              userId: session.userId,
              badgeId: evaluated.earnedBadge,
            },
          },
          update: {},
          create: {
            userId: session.userId,
            badgeId: evaluated.earnedBadge,
          },
        });
        unlockedBadges.push(evaluated.earnedBadge);
      }

      await tx.match.update({
        where: { id: matchId },
        data: {
          roundState: evaluated.updatedRoundState as unknown as Prisma.InputJsonValue,
        },
      });

      const advanceResult = await advanceRoundIfReadyOrExpired(tx, matchId);

      // Keep awardedScore aligned with any Cyber Boss Rush +50 synergy bonus applied.
      const finalAwardedScore =
        advanceResult.synergyBonusApplied && evaluated.awardedScore > 0
          ? evaluated.awardedScore + 50
          : evaluated.awardedScore;

      let leaderboard = advanceResult.leaderboard;
      if (leaderboard.length === 0) {
        const allSubmissions = await tx.matchSubmission.findMany({
          where: { matchId },
          select: { userId: true, awardedScore: true },
        });
        const scoreByUser = new Map<string, number>();
        for (const sub of allSubmissions) {
          scoreByUser.set(sub.userId, (scoreByUser.get(sub.userId) ?? 0) + sub.awardedScore);
        }
        leaderboard = match.room.players.map((p) => ({
          userId: p.userId,
          username: p.user.username,
          isHost: p.userId === match.room.hostUserId,
          isReady: p.isReady,
          score: scoreByUser.get(p.userId) ?? 0,
        }));
      }

      const playerTotal =
        leaderboard.find((p) => p.userId === session.userId)?.score ?? finalAwardedScore;

      if (advanceResult.badgesByUser[session.userId]?.includes('first-match')) {
        if (!unlockedBadges.includes('first-match')) {
          unlockedBadges.push('first-match');
        }
      }

      return {
        roomCode: match.room.code,
        groundTruth: currentRound.groundTruth as ServerRoundGroundTruth,
        isCorrect: evaluated.isCorrect,
        awardedScore: finalAwardedScore,
        totalPlayerScore: playerTotal,
        unlockedBadges,
        leaderboard,
        bossHpPercent: evaluated.updatedRoundState.bossHpPercent,
        advanceEvents: advanceResult.events,
      };
    });

    const feedbackLines = await generateKidSafeFeedback({
      userId: session.userId,
      minigameId,
      isCorrect: outcome.isCorrect,
      locale: locale ?? 'vi',
      groundTruth: outcome.groundTruth,
    });

    await broadcastRoomEvent(outcome.roomCode, {
      type: 'score_update',
      leaderboard: outcome.leaderboard.map((p) => ({
        userId: p.userId,
        username: p.username,
        score: p.score,
      })),
      ...(outcome.bossHpPercent !== undefined ? { bossHpPercent: outcome.bossHpPercent } : {}),
    });

    for (const event of outcome.advanceEvents) {
      await broadcastRoomEvent(outcome.roomCode, event);
    }

    const responseBody: MinigameSubmissionResponse = {
      accepted: true,
      roundIndex,
      awardedScore: outcome.awardedScore,
      totalPlayerScore: outcome.totalPlayerScore,
      isCorrect: outcome.isCorrect,
      feedbackLines,
      unlockedBadges: outcome.unlockedBadges,
    };

    return NextResponse.json(responseBody, { status: 200 });
  } catch (error) {
    if (error instanceof SubmitError) {
      return jsonError(error.status, error.code, error.message);
    }
    return jsonError(500, 'SUBMISSION_FAILED', 'Could not evaluate submission.');
  }
}
