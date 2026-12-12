import 'server-only';
import type { ValidatorOutcome } from '@/lib/games/validators/password-forge';
import type { ServerRoundGroundTruth } from '@/types/game';

export type PhishingBridgeGroundTruth = Extract<ServerRoundGroundTruth, { minigameId: 'phishing-bridge' }>;

/**
 * Server-only ground-truth evaluator for Phishing Bridge.
 * Rewards crossing the verified authentic domain and penalizes typosquatting/fake download traps.
 */
export function validatePhishingBridgeChoice(params: {
  groundTruth: PhishingBridgeGroundTruth;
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
    awardedScore: 125 + Math.round(50 * speedRatio),
    unlocksBadge: true,
  };
}
