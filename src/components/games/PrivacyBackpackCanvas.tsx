'use client';

import { Backpack, Globe2 } from 'lucide-react';
import { useState } from 'react';
import { Group, Layer, Rect, Stage, Text } from 'react-konva';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import type { PrivacyBackpackClientPayload } from '@/types/game';

interface PrivacyBackpackCanvasProps {
  round: PrivacyBackpackClientPayload;
  disabled: boolean;
  onSubmitChoice: (choiceId: string) => void;
}

export default function PrivacyBackpackCanvas({
  round,
  disabled,
  onSubmitChoice,
}: PrivacyBackpackCanvasProps) {
  const { locale, pickLines, pickText } = useLocale();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const itemLabel = pickText(round.itemCard.label);

  function handleSelect(choiceId: string) {
    if (disabled) return;
    setSelectedId(choiceId);
    onSubmitChoice(choiceId);
  }

  return (
    <div className="space-y-4" data-testid="minigame-privacy-backpack">
      <MascotDialogue lines={pickLines(round.promptLines)} />

      <div className="overflow-hidden rounded-3xl border-4 border-sky-200 bg-sky-50 p-2 shadow-inner">
        <Stage width={640} height={220} className="mx-auto max-w-full">
          <Layer>
            <Rect x={0} y={0} width={640} height={220} fill="#F0F9FF" cornerRadius={20} />

            {/* Secret Safe Backpack Zone (Left) */}
            <Group
              x={24}
              y={26}
              onClick={() => round.choices[0] && handleSelect(round.choices[0].choice_id)}
              onTap={() => round.choices[0] && handleSelect(round.choices[0].choice_id)}
            >
              <Rect
                width={200}
                height={168}
                fill="#ECFDF5"
                stroke="#10B981"
                strokeWidth={4}
                cornerRadius={20}
              />
              <Text
                x={12}
                y={72}
                width={176}
                align="center"
                text={locale === 'vi' ? 'BA LÔ BÍ MẬT\n(Riêng Tư)' : 'SECRET SAFE\n(Private)'}
                fontSize={16}
                fontStyle="bold"
                fill="#065F46"
              />
            </Group>

            {/* Draggable Item Card (Center) */}
            <Group
              x={236}
              y={54}
              draggable={!disabled}
              onDragEnd={(event) => {
                const cardCenterX = event.target.x() + 84;
                if (cardCenterX < 230 && round.choices[0]) {
                  handleSelect(round.choices[0].choice_id);
                } else if (cardCenterX > 410 && round.choices[1]) {
                  handleSelect(round.choices[1].choice_id);
                } else {
                  event.target.position({ x: 236, y: 54 });
                }
              }}
            >
              <Rect
                width={168}
                height={112}
                fill="#FEF3C7"
                stroke="#F59E0B"
                strokeWidth={4}
                cornerRadius={18}
              />
              <Text
                x={12}
                y={36}
                width={144}
                align="center"
                text={itemLabel}
                fontSize={16}
                fontStyle="bold"
                fill="#78350F"
              />
            </Group>

            {/* Public Bulletin Board Zone (Right) */}
            <Group
              x={416}
              y={26}
              onClick={() => round.choices[1] && handleSelect(round.choices[1].choice_id)}
              onTap={() => round.choices[1] && handleSelect(round.choices[1].choice_id)}
            >
              <Rect
                width={200}
                height={168}
                fill="#FFF1F2"
                stroke="#FB7185"
                strokeWidth={4}
                cornerRadius={20}
              />
              <Text
                x={12}
                y={72}
                width={176}
                align="center"
                text={locale === 'vi' ? 'BẢNG CÔNG KHAI\n(Ai Cũng Thấy)' : 'PUBLIC BOARD\n(Everyone Sees)'}
                fontSize={16}
                fontStyle="bold"
                fill="#9F1239"
              />
            </Group>
          </Layer>
        </Stage>
      </div>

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
            {idx === 0 ? <Backpack className="h-5 w-5" /> : <Globe2 className="h-5 w-5" />}
            <span>{pickText(choice.label)}</span>
          </ChunkyButton>
        ))}
      </div>
    </div>
  );
}
