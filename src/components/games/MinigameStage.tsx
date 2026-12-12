'use client';

import dynamic from 'next/dynamic';
import type { ClientRoundPayload } from '@/types/game';

const PasswordForgeCanvas = dynamic(() => import('@/components/games/PasswordForgeCanvas'), {
  ssr: false,
});
const ChatDetectiveCanvas = dynamic(() => import('@/components/games/ChatDetectiveCanvas'), {
  ssr: false,
});
const PrivacyBackpackCanvas = dynamic(() => import('@/components/games/PrivacyBackpackCanvas'), {
  ssr: false,
});
const PhishingBridge = dynamic(() => import('@/components/games/PhishingBridge'), {
  ssr: false,
});
const TruthLens = dynamic(() => import('@/components/games/TruthLens'), {
  ssr: false,
});
const CyberBossRush = dynamic(() => import('@/components/games/CyberBossRush'), {
  ssr: false,
});

interface MinigameStageProps {
  round: ClientRoundPayload;
  liveBossHpPercent?: number;
  disabled: boolean;
  onSubmitChoice: (choiceId: string) => void;
}

export function MinigameStage({
  round,
  liveBossHpPercent,
  disabled,
  onSubmitChoice,
}: MinigameStageProps) {
  switch (round.minigameId) {
    case 'password-forge':
      return (
        <PasswordForgeCanvas
          round={round}
          disabled={disabled}
          onSubmitChoice={onSubmitChoice}
        />
      );
    case 'chat-detective':
      return (
        <ChatDetectiveCanvas
          round={round}
          disabled={disabled}
          onSubmitChoice={onSubmitChoice}
        />
      );
    case 'privacy-backpack':
      return (
        <PrivacyBackpackCanvas
          round={round}
          disabled={disabled}
          onSubmitChoice={onSubmitChoice}
        />
      );
    case 'phishing-bridge':
      return (
        <PhishingBridge
          round={round}
          disabled={disabled}
          onSubmitChoice={onSubmitChoice}
        />
      );
    case 'truth-lens':
      return (
        <TruthLens
          round={round}
          disabled={disabled}
          onSubmitChoice={onSubmitChoice}
        />
      );
    case 'cyber-boss-rush':
      return (
        <CyberBossRush
          round={round}
          liveBossHpPercent={liveBossHpPercent}
          disabled={disabled}
          onSubmitChoice={onSubmitChoice}
        />
      );
  }
}
