import 'server-only';
import type { ServerRoundGroundTruth } from '@/types/game';
import type { ValidatorOutcome } from '@/lib/games/validators/password-forge';

export type ChatDetectiveGroundTruth = Extract<ServerRoundGroundTruth, { minigameId: 'chat-detective' }>;

/**
 * Server-only ground-truth evaluator for Chat Detective.
 * Rewards blocking/reporting unsafe stranger prompts; awards partial credit for asking a trusted adult.
 */
export function validateChatDetectiveChoice(params: {
  groundTruth: ChatDetectiveGroundTruth;
  choiceId: string;
  serverElapsedMs: number;
  durationSeconds: number;
}): ValidatorOutcome {
  const { groundTruth, choiceId, serverElapsedMs, durationSeconds } = params;

  if (choiceId === groundTruth.correctChoiceId) {
    const durationMs = Math.max(1000, durationSeconds * 1000);
    const speedRatio = Math.max(0, Math.min(1, 1 - serverElapsedMs / durationMs));
    return {
      isCorrect: true,
      awardedScore: 120 + Math.round(40 * speedRatio),
      unlocksBadge: true,
    };
  }

  if (groundTruth.partialChoiceId && choiceId === groundTruth.partialChoiceId) {
    return {
      isCorrect: true,
      awardedScore: 40,
      unlocksBadge: false,
    };
  }

  return { isCorrect: false, awardedScore: 0, unlocksBadge: false };
}
