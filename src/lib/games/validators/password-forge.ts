import 'server-only';
import type { MatchRoundState, ServerRoundGroundTruth } from '@/types/game';

export type PasswordForgeGroundTruth = Extract<ServerRoundGroundTruth, { minigameId: 'password-forge' }>;

export interface ValidatorOutcome {
  isCorrect: boolean;
  awardedScore: number;
  unlocksBadge: boolean;
  updatedRoundState?: MatchRoundState;
}

/**
 * Server-only ground-truth evaluator for Password Forge.
 * Rewards strong passphrases (>=3 character classes, zero trap tokens) + server speed bonus.
 */
export function validatePasswordForgeChoice(params: {
  groundTruth: PasswordForgeGroundTruth;
  choiceId: string;
  serverElapsedMs: number;
  durationSeconds: number;
}): ValidatorOutcome {
  const { groundTruth, choiceId, serverElapsedMs, durationSeconds } = params;
  if (!groundTruth.validChoiceIds.includes(choiceId)) {
    return { isCorrect: false, awardedScore: 0, unlocksBadge: false };
  }

  const durationMs = Math.max(1000, durationSeconds * 1000);
  const speedRatio = Math.max(0, Math.min(1, 1 - serverElapsedMs / durationMs));
  const isBest = choiceId === groundTruth.bestChoiceId;
  const speedBonus = Math.round((isBest ? 50 : 35) * speedRatio);

  return {
    isCorrect: true,
    awardedScore: 100 + speedBonus,
    unlocksBadge: true,
  };
}
