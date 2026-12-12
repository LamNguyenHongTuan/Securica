'use client';

import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Circle, Layer, Rect, Stage, Text } from 'react-konva';
import { ChunkyButton, type ChunkyVariant } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import type { ChatDetectiveClientPayload } from '@/types/game';

interface ChatDetectiveCanvasProps {
  round: ChatDetectiveClientPayload;
  disabled: boolean;
  onSubmitChoice: (choiceId: string) => void;
}

const COLOR_TO_VARIANT: Record<'green' | 'red' | 'amber', ChunkyVariant> = {
  green: 'emerald',
  red: 'rose',
  amber: 'amber',
};

export default function ChatDetectiveCanvas({
  round,
  disabled,
  onSubmitChoice,
}: ChatDetectiveCanvasProps) {
  const { pickLines, pickText } = useLocale();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const lines = pickLines(round.promptLines);

  function handleSelect(choiceId: string) {
    if (disabled) return;
    setSelectedId(choiceId);
    onSubmitChoice(choiceId);
  }

  return (
    <div className="space-y-4" data-testid="minigame-chat-detective">
      <MascotDialogue lines={lines} mood="alert" />

      <div className="overflow-hidden rounded-3xl border-4 border-sky-200 bg-sky-100 p-2 shadow-inner">
        <Stage width={640} height={210} className="mx-auto max-w-full">
          <Layer>
            <Rect x={0} y={0} width={640} height={210} fill="#E0F2FE" cornerRadius={20} />
            {/* Stranger Avatar Card */}
            <Circle x={74} y={96} radius={34} fill="#F43F5E" stroke="#FFFFFF" strokeWidth={4} />
            <Text x={34} y={140} width={80} align="center" text={round.npcAlias} fontSize={13} fontStyle="bold" fill="#881337" />
            {/* Simulated Comic Speech Bubble (strictly <= 2 lines) */}
            <Rect
              x={132}
              y={44}
              width={460}
              height={110}
              fill="#FFFFFF"
              stroke="#FDA4AF"
              strokeWidth={4}
              cornerRadius={22}
            />
            <Text
              x={152}
              y={66}
              width={420}
              text={lines.join('\n')}
              fontSize={18}
              lineHeight={1.35}
              fontStyle="bold"
              fill="#0F172A"
            />
            {/* Detective Lens Graphic */}
            <Circle x={576} y={158} radius={26} fill="#FEF3C7" stroke="#D97706" strokeWidth={5} />
          </Layer>
        </Stage>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {round.actions.map((action) => (
          <ChunkyButton
            key={action.choice_id}
            variant={selectedId === action.choice_id ? 'sky' : COLOR_TO_VARIANT[action.badgeColor]}
            disabled={disabled}
            onClick={() => handleSelect(action.choice_id)}
            data-testid={`choice-${action.choice_id}`}
            className="w-full"
          >
            <ShieldAlert className="h-5 w-5" />
            <span>{pickText(action.label)}</span>
          </ChunkyButton>
        ))}
      </div>
    </div>
  );
}
