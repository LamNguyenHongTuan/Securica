'use client';

import { Search } from 'lucide-react';
import { useState } from 'react';
import { Circle, Group, Layer, Rect, Stage, Text } from 'react-konva';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useSound } from '@/components/ui/SoundProvider';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import type { TruthLensClientPayload } from '@/types/game';

interface TruthLensProps {
  round: TruthLensClientPayload;
  disabled: boolean;
  onSubmitChoice: (choiceId: string) => void;
}

export default function TruthLens({ round, disabled, onSubmitChoice }: TruthLensProps) {
  const { locale, pickLines, pickText, t } = useLocale();
  const { playCue } = useSound();
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  function revealClue(clueId: string) {
    if (revealedIds.includes(clueId)) {
      return;
    }
    playCue('tap');
    setRevealedIds((prev) => (prev.includes(clueId) ? prev : [...prev, clueId]));
  }

  function inspectLensPosition(lensX: number, lensY: number) {
    round.headlineCard.clueHotspots.forEach((clue, idx) => {
      const targetX = 140 + idx * 320;
      const targetY = 176;
      const distance = Math.hypot(lensX - targetX, lensY - targetY);
      if (distance <= 95) {
        revealClue(clue.id);
      }
    });
  }

  function handleSelect(choiceId: string) {
    if (disabled) return;
    setSelectedId(choiceId);
    onSubmitChoice(choiceId);
  }

  return (
    <div className="space-y-4" data-testid="minigame-truth-lens">
      <MascotDialogue lines={pickLines(round.promptLines)} />

      <div className="overflow-hidden rounded-3xl border-4 border-sky-200 bg-amber-50 p-2 shadow-inner">
        <Stage width={640} height={220} className="mx-auto max-w-full">
          <Layer>
            {/* Newsroom Desk */}
            <Rect x={0} y={0} width={640} height={220} fill="#FEF3C7" cornerRadius={20} />
            {/* Post / Headline Card */}
            <Rect
              x={36}
              y={24}
              width={568}
              height={110}
              fill="#FFFFFF"
              stroke="#F59E0B"
              strokeWidth={4}
              cornerRadius={18}
            />
            <Text
              x={56}
              y={44}
              width={528}
              align="center"
              text={pickText(round.headlineCard.title)}
              fontSize={19}
              fontStyle="bold"
              fill="#0F172A"
            />

            {/* Clue Hotspots on Card */}
            {round.headlineCard.clueHotspots.map((clue, idx) => {
              const cx = 140 + idx * 320;
              const isRevealed = revealedIds.includes(clue.id);
              return (
                <Group
                  key={clue.id}
                  x={cx}
                  y={152}
                  onClick={() => revealClue(clue.id)}
                  onTap={() => revealClue(clue.id)}
                >
                  <Rect
                    x={-90}
                    y={0}
                    width={220}
                    height={48}
                    fill={isRevealed ? '#ECFDF5' : '#E0F2FE'}
                    stroke={isRevealed ? '#10B981' : '#0284C7'}
                    strokeWidth={3}
                    cornerRadius={14}
                  />
                  <Text
                    x={-80}
                    y={15}
                    width={200}
                    align="center"
                    text={
                      isRevealed
                        ? pickText(clue.hint)
                        : locale === 'vi'
                          ? `Đầu mối #${idx + 1}`
                          : `Clue #${idx + 1}`
                    }
                    fontSize={13}
                    fontStyle="bold"
                    fill="#0F172A"
                  />
                </Group>
              );
            })}

            {/* Draggable Magnifying Lens */}
            <Group
              x={320}
              y={88}
              draggable
              onDragMove={(event) => inspectLensPosition(event.target.x(), event.target.y())}
              onDragEnd={(event) => inspectLensPosition(event.target.x(), event.target.y())}
            >
              <Circle radius={34} fill="rgba(56, 189, 248, 0.28)" stroke="#0284C7" strokeWidth={6} />
              <Rect x={22} y={22} width={28} height={10} rotation={45} fill="#B45309" cornerRadius={4} />
            </Group>
          </Layer>
        </Stage>
      </div>

      {/* Accessible >=48px Clue Inspector Buttons */}
      <div className="space-y-2">
        <p className="text-xs font-extrabold uppercase tracking-wide text-sky-900">
          {t.truthLensCluesTitle} — {t.truthLensTapHint}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {round.headlineCard.clueHotspots.map((clue, idx) => {
            const isRevealed = revealedIds.includes(clue.id);
            return (
              <ChunkyButton
                key={clue.id}
                variant={isRevealed ? 'amber' : 'slate'}
                onClick={() => revealClue(clue.id)}
                data-testid={`truth-clue-${clue.id}`}
                className="w-full text-sm"
              >
                <Search className="h-4 w-4 shrink-0" />
                <span>
                  {isRevealed
                    ? pickText(clue.hint)
                    : locale === 'vi'
                      ? `Đầu mối #${idx + 1}`
                      : `Clue #${idx + 1}`}
                </span>
              </ChunkyButton>
            );
          })}
        </div>
      </div>

      {/* Classification Choices */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {round.choices.map((choice, idx) => (
          <ChunkyButton
            key={choice.choice_id}
            variant={selectedId === choice.choice_id ? 'sky' : idx === 0 ? 'emerald' : 'rose'}
            disabled={disabled}
            onClick={() => handleSelect(choice.choice_id)}
            data-testid={`choice-${choice.choice_id}`}
            className="w-full"
          >
            <span>{pickText(choice.label)}</span>
          </ChunkyButton>
        ))}
      </div>
    </div>
  );
}
