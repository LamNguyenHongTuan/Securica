import 'server-only';
import type { ValidatorOutcome } from '@/lib/games/validators/password-forge';
import type { MatchRoundState, ServerRoundGroundTruth } from '@/types/game';

export type CyberBossRushGroundTruth = Extract<ServerRoundGroundTruth, { minigameId: 'cyber-boss-rush' }>;

export interface BossRushOutcome extends ValidatorOutcome {
  updatedRoundState: MatchRoundState;
}

/**
 * Server-only ground-truth evaluator for Cyber Boss Rush.
 * Applies counter-shield damage to server `roundState.bossHpPercent` and tracks squad synergy.
 */
export function validateCyberBossRushChoice(params: {
  groundTruth: CyberBossRushGroundTruth;
  choiceId: string;
  serverElapsedMs: number;
  durationSeconds: number;
  currentRoundState: MatchRoundState;
}): BossRushOutcome {
  const { groundTruth, choiceId, serverElapsedMs, durationSeconds, currentRoundState } = params;
  const nextState: MatchRoundState = { ...currentRoundState };

  if (choiceId !== groundTruth.correctChoiceId) {
    return {
      isCorrect: false,
      awardedScore: 0,
      unlocksBadge: false,
      updatedRoundState: nextState,
    };
  }

  const durationMs = Math.max(1000, durationSeconds * 1000);
  const speedRatio = Math.max(0, Math.min(1, 1 - serverElapsedMs / durationMs));
  const currentHp = nextState.bossHpPercent ?? 100;

  nextState.bossHpPercent = Math.max(0, currentHp - groundTruth.bossDamageOnHit);
  nextState.roundDeflectCount = (nextState.roundDeflectCount ?? 0) + 1;

  return {
    isCorrect: true,
    awardedScore: 150 + Math.round(50 * speedRatio),
    unlocksBadge: true,
    updatedRoundState: nextState,
  };
}
