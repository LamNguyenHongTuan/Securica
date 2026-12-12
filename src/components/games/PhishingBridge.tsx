'use client';

import { motion } from 'framer-motion';
import { Link2 } from 'lucide-react';
import { useState } from 'react';
import { Circle, Group, Layer, Rect, Stage, Text } from 'react-konva';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import type { PhishingBridgeClientPayload } from '@/types/game';

interface PhishingBridgeProps {
  round: PhishingBridgeClientPayload;
  disabled: boolean;
  onSubmitChoice: (choiceId: string) => void;
}

export default function PhishingBridge({ round, disabled, onSubmitChoice }: PhishingBridgeProps) {
  const { pickLines, pickText, t } = useLocale();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIndex = round.bridges.findIndex((b) => b.choice_id === selectedId);

  function handleSelect(choiceId: string) {
    if (disabled) return;
    setSelectedId(choiceId);
    onSubmitChoice(choiceId);
  }

  return (
    <div className="space-y-4" data-testid="minigame-phishing-bridge">
      <MascotDialogue lines={pickLines(round.promptLines)} mood="alert" />

      <div className="overflow-hidden rounded-3xl border-4 border-sky-200 bg-sky-900 p-2 shadow-inner">
        <Stage width={640} height={240} className="mx-auto max-w-full">
          <Layer>
            {/* Sky & Chasm */}
            <Rect x={0} y={0} width={640} height={240} fill="#075985" cornerRadius={20} />
            <Rect x={0} y={190} width={640} height={50} fill="#0F172A" cornerRadius={12} />
            {/* Left & Right Cliffs */}
            <Rect x={0} y={20} width={88} height={204} fill="#10B981" cornerRadius={14} />
            <Rect x={552} y={20} width={88} height={204} fill="#10B981" cornerRadius={14} />

            {/* 3 Rope Bridges (>= 48px height touch targets) */}
            {round.bridges.map((bridge, idx) => {
              const by = 24 + idx * 60;
              const isSelected = selectedId === bridge.choice_id;
              return (
                <Group
                  key={bridge.choice_id}
                  x={92}
                  y={by}
                  onClick={() => handleSelect(bridge.choice_id)}
                  onTap={() => handleSelect(bridge.choice_id)}
                >
                  <Rect
                    width={456}
                    height={48}
                    fill={isSelected ? '#34D399' : '#FDE68A'}
                    stroke={isSelected ? '#FFFFFF' : '#B45309'}
                    strokeWidth={3}
                    cornerRadius={12}
                  />
                  <Text
                    x={14}
                    y={16}
                    width={296}
                    text={bridge.displayUrl}
                    fontSize={14}
                    fontStyle="bold"
                    fill="#0F172A"
                  />
                  <Text
                    x={318}
                    y={16}
                    width={126}
                    align="right"
                    text={pickText(bridge.urgencyTag)}
                    fontSize={12}
                    fontStyle="bold"
                    fill="#9F1239"
                  />
                </Group>
              );
            })}

            {/* CyberScout Explorer Avatar Crossing */}
            <Circle
              x={selectedIndex >= 0 ? 520 : 48}
              y={selectedIndex >= 0 ? 48 + selectedIndex * 60 : 112}
              radius={20}
              fill="#38BDF8"
              stroke="#FFFFFF"
              strokeWidth={4}
            />
          </Layer>
        </Stage>
      </div>

      <p className="text-center text-xs font-extrabold text-sky-800">{t.phishingCheckHint}</p>

      <div className="grid grid-cols-1 gap-3">
        {round.bridges.map((bridge) => (
          <motion.div key={bridge.choice_id} whileHover={{ scale: 1.01 }}>
            <ChunkyButton
              variant={selectedId === bridge.choice_id ? 'emerald' : 'slate'}
              disabled={disabled}
              onClick={() => handleSelect(bridge.choice_id)}
              data-testid={`choice-${bridge.choice_id}`}
              className="w-full justify-between px-4"
            >
              <span className="inline-flex items-center gap-2 font-mono text-sm sm:text-base">
                <Link2 className="h-5 w-5 shrink-0 text-sky-600" />
                <span>{bridge.displayUrl}</span>
              </span>
              <span className="rounded-xl bg-amber-100 px-2.5 py-1 text-xs font-black text-amber-900">
                {pickText(bridge.urgencyTag)}
              </span>
            </ChunkyButton>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
