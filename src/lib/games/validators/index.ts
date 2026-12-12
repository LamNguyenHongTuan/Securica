import 'server-only';
import { validateChatDetectiveChoice } from '@/lib/games/validators/chat-detective';
import { validateCyberBossRushChoice } from '@/lib/games/validators/cyber-boss-rush';
import { validatePasswordForgeChoice, type ValidatorOutcome } from '@/lib/games/validators/password-forge';
import { validatePhishingBridgeChoice } from '@/lib/games/validators/phishing-bridge';
import { validatePrivacyBackpackChoice } from '@/lib/games/validators/privacy-backpack';
import { validateTruthLensChoice } from '@/lib/games/validators/truth-lens';
import type { MatchRoundState, ServerRoundGroundTruth } from '@/types/game';

export type { ValidatorOutcome };

/**
 * Dispatches server-only ground-truth evaluation for all 6 registered minigames.
 */
export function evaluateMinigameRound(params: {
  groundTruth: ServerRoundGroundTruth;
  choiceId: string;
  serverElapsedMs: number;
  durationSeconds: number;
  currentRoundState?: MatchRoundState;
}): ValidatorOutcome {
  switch (params.groundTruth.minigameId) {
    case 'password-forge':
      return validatePasswordForgeChoice({
        groundTruth: params.groundTruth,
        choiceId: params.choiceId,
        serverElapsedMs: params.serverElapsedMs,
        durationSeconds: params.durationSeconds,
      });
    case 'chat-detective':
      return validateChatDetectiveChoice({
        groundTruth: params.groundTruth,
        choiceId: params.choiceId,
        serverElapsedMs: params.serverElapsedMs,
        durationSeconds: params.durationSeconds,
      });
    case 'privacy-backpack':
      return validatePrivacyBackpackChoice({
        groundTruth: params.groundTruth,
        choiceId: params.choiceId,
        serverElapsedMs: params.serverElapsedMs,
        durationSeconds: params.durationSeconds,
      });
    case 'phishing-bridge':
      return validatePhishingBridgeChoice({
        groundTruth: params.groundTruth,
        choiceId: params.choiceId,
        serverElapsedMs: params.serverElapsedMs,
        durationSeconds: params.durationSeconds,
      });
    case 'truth-lens':
      return validateTruthLensChoice({
        groundTruth: params.groundTruth,
        choiceId: params.choiceId,
        serverElapsedMs: params.serverElapsedMs,
        durationSeconds: params.durationSeconds,
      });
    case 'cyber-boss-rush':
      return validateCyberBossRushChoice({
        groundTruth: params.groundTruth,
        choiceId: params.choiceId,
        serverElapsedMs: params.serverElapsedMs,
        durationSeconds: params.durationSeconds,
        currentRoundState: params.currentRoundState ?? {},
      });
  }
}

export const evaluateMilestone1Round = evaluateMinigameRound;
