import 'server-only';
import type { ValidatorOutcome } from '@/lib/games/validators/password-forge';
import type { ServerRoundGroundTruth } from '@/types/game';

export type TruthLensGroundTruth = Extract<ServerRoundGroundTruth, { minigameId: 'truth-lens' }>;

/**
 * Server-only ground-truth evaluator for Truth Lens.
 * Rewards identifying misinformation/fake malware claims vs verified facts.
 */
export function validateTruthLensChoice(params: {
  groundTruth: TruthLensGroundTruth;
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
    awardedScore: 120 + Math.round(40 * speedRatio),
    unlocksBadge: true,
  };
}
