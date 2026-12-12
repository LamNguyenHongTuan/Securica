import 'server-only';
import type { ServerRoundGroundTruth } from '@/types/game';
import type { ValidatorOutcome } from '@/lib/games/validators/password-forge';

export type PrivacyBackpackGroundTruth = Extract<ServerRoundGroundTruth, { minigameId: 'privacy-backpack' }>;

/**
 * Server-only ground-truth evaluator for Privacy Backpack.
 * Rewards locking private PII inside the Secret Safe and keeping only safe facts public.
 */
export function validatePrivacyBackpackChoice(params: {
  groundTruth: PrivacyBackpackGroundTruth;
  choiceId: string;
  serverElapsedMs: number;
  durationSeconds: number;
}): ValidatorOutcome {
  const { groundTruth, choiceId, serverElapsedMs, durationSeconds } = params;

  if (choiceId !== groundTruth.correctChoiceId) {
    return { isCorrect: false, awardedScore: 0, unlocksBadge: false };
  }

  const durationMs = Math.max(1000, durationSeconds * 1000);
  const speedRatio = Math.max(0, Math.min(1, 1 - serverElapsedMs / durationMs));

  return {
    isCorrect: true,
    awardedScore: 100 + Math.round(50 * speedRatio),
    unlocksBadge: true,
  };
}
