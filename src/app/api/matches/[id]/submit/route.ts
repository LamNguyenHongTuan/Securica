import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateKidSafeFeedback } from '@/lib/ai/guardrails';
import { getAuthenticatedSession } from '@/lib/security/session';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import { evaluateChoiceAgainstGroundTruth } from '@/lib/server/match-engine';
import { broadcastRoomEvent } from '@/lib/server/realtime';
import { ROOM_INACTIVITY_TTL_MS, runSerializableTx } from '@/lib/server/rooms';
import {
  MinigameSubmissionSchema,
  type BadgeId,
  type ClientRoundPayload,
  type MatchRoundState,
  type MinigameSubmissionResponse,
  type RoomPlayerSummary,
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

      const roundSubmissions = await tx.matchSubmission.findMany({
        where: { matchId, roundIndex },
        select: { userId: true, awardedScore: true },
      });

      const allPlayersSubmitted = roundSubmissions.length >= match.room.players.length;
      const nextRoundState: MatchRoundState = { ...evaluated.updatedRoundState };

      // Award Cyber Boss Rush squad synergy bonus when round finishes and threshold met.
      if (allPlayersSubmitted && currentRound.groundTruth.minigameId === 'cyber-boss-rush') {
        const deflectRatio =
          match.room.players.length > 0
            ? (nextRoundState.roundDeflectCount ?? 0) / match.room.players.length
            : 0;
        if (deflectRatio >= currentRound.groundTruth.teamSynergyThreshold) {
          await tx.matchSubmission.updateMany({
            where: { matchId, roundIndex, awardedScore: { gt: 0 } },
            data: { awardedScore: { increment: 50 } },
          });
        }
      }

      let nextRoundPayload: ClientRoundPayload | null = null;
      let nextRoundExpiresAt: string | null = null;
      let matchCompleted = false;
      const badgesByUser: Record<string, BadgeId[]> = {};

      if (allPlayersSubmitted) {
        const nextRoundIndex = roundIndex + 1;
        const upcoming = storedRounds[nextRoundIndex];
        if (upcoming) {
          const nextExpires = new Date(
            now.getTime() + upcoming.clientPayload.durationSeconds * 1000
          );
          nextRoundState.roundDeflectCount = 0;

          await tx.match.update({
            where: { id: matchId },
            data: {
              currentRound: nextRoundIndex,
              roundStartedAt: now,
              roundExpiresAt: nextExpires,
              roundState: nextRoundState as unknown as Prisma.InputJsonValue,
            },
          });

          nextRoundPayload = {
            ...upcoming.clientPayload,
            ...(nextRoundState.bossHpPercent !== undefined &&
            upcoming.clientPayload.minigameId === 'cyber-boss-rush'
              ? { bossHpPercent: nextRoundState.bossHpPercent }
              : {}),
          };
          nextRoundExpiresAt = nextExpires.toISOString();
        } else {
          matchCompleted = true;
          await tx.match.update({
            where: { id: matchId },
            data: {
              status: 'COMPLETED',
              roundState: nextRoundState as unknown as Prisma.InputJsonValue,
            },
          });
          await tx.room.update({
            where: { id: match.roomId },
            data: {
              status: 'COMPLETED',
              expiresAt: new Date(Date.now() + ROOM_INACTIVITY_TTL_MS),
            },
          });

          for (const player of match.room.players) {
            await tx.userBadge.upsert({
              where: {
                userId_badgeId: {
                  userId: player.userId,
                  badgeId: 'first-match',
                },
              },
              update: {},
              create: {
                userId: player.userId,
                badgeId: 'first-match',
              },
            });
            const userBadges = await tx.userBadge.findMany({
              where: { userId: player.userId },
              select: { badgeId: true },
            });
            badgesByUser[player.userId] = userBadges.map((b) => b.badgeId as BadgeId);
          }
          if (!unlockedBadges.includes('first-match')) {
            unlockedBadges.push('first-match');
          }
        }
      } else {
        await tx.match.update({
          where: { id: matchId },
          data: {
            roundState: nextRoundState as unknown as Prisma.InputJsonValue,
          },
        });
      }

      const allSubmissions = await tx.matchSubmission.findMany({
        where: { matchId },
        select: { userId: true, awardedScore: true },
      });

      const scoreByUser = new Map<string, number>();
      for (const sub of allSubmissions) {
        scoreByUser.set(sub.userId, (scoreByUser.get(sub.userId) ?? 0) + sub.awardedScore);
      }

      const leaderboard: RoomPlayerSummary[] = match.room.players.map((p) => ({
        userId: p.userId,
        username: p.user.username,
        isHost: p.userId === match.room.hostUserId,
        isReady: p.isReady,
        score: scoreByUser.get(p.userId) ?? 0,
      }));

      return {
        roomCode: match.room.code,
        groundTruth: currentRound.groundTruth as ServerRoundGroundTruth,
        isCorrect: evaluated.isCorrect,
        awardedScore: evaluated.awardedScore,
        totalPlayerScore: scoreByUser.get(session.userId) ?? evaluated.awardedScore,
        unlockedBadges,
        leaderboard,
        bossHpPercent: nextRoundState.bossHpPercent,
        allPlayersSubmitted,
        nextRoundPayload,
        nextRoundExpiresAt,
        matchCompleted,
        badgesByUser,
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

    if (outcome.allPlayersSubmitted) {
      await broadcastRoomEvent(outcome.roomCode, {
        type: 'round_end',
        roundIndex,
        ...(outcome.bossHpPercent !== undefined ? { bossHpPercent: outcome.bossHpPercent } : {}),
      });

      if (outcome.nextRoundPayload && outcome.nextRoundExpiresAt) {
        await broadcastRoomEvent(outcome.roomCode, {
          type: 'round_start',
          matchId,
          round: outcome.nextRoundPayload,
          roundExpiresAt: outcome.nextRoundExpiresAt,
        });
      } else if (outcome.matchCompleted) {
        await broadcastRoomEvent(outcome.roomCode, {
          type: 'match_complete',
          matchId,
          leaderboard: outcome.leaderboard,
          badgesByUser: outcome.badgesByUser,
        });
      }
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
