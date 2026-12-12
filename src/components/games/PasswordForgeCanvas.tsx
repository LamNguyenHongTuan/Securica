'use client';

import { Flame, KeyRound, Rocket, Shield } from 'lucide-react';
import { useState } from 'react';
import { Circle, Group, Layer, Rect, Stage, Text } from 'react-konva';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import type { PasswordForgeClientPayload } from '@/types/game';

interface PasswordForgeCanvasProps {
  round: PasswordForgeClientPayload;
  disabled: boolean;
  onSubmitChoice: (choiceId: string) => void;
}

function ForgeIcon({ icon }: { icon: 'shield' | 'cracker' | 'cake' | 'rocket' }) {
  switch (icon) {
    case 'shield':
      return <Shield className="h-5 w-5" />;
    case 'rocket':
      return <Rocket className="h-5 w-5" />;
    case 'cake':
      return <Flame className="h-5 w-5" />;
    default:
      return <KeyRound className="h-5 w-5" />;
  }
}

export default function PasswordForgeCanvas({
  round,
  disabled,
  onSubmitChoice,
}: PasswordForgeCanvasProps) {
  const { locale, pickLines } = useLocale();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  function handleSelect(choiceId: string) {
    if (disabled) return;
    setSelectedId(choiceId);
    onSubmitChoice(choiceId);
  }

  return (
    <div className="space-y-4" data-testid="minigame-password-forge">
      <MascotDialogue lines={pickLines(round.promptLines)} />

      <div className="overflow-hidden rounded-3xl border-4 border-sky-200 bg-sky-950 p-2 shadow-inner">
        <Stage width={640} height={224} className="mx-auto max-w-full">
          <Layer>
            {/* 2D Forge Workshop Backdrop */}
            <Rect x={0} y={0} width={640} height={224} fill="#0C4A6E" cornerRadius={20} />
            {/* Glowing Anvil (strictly separated above crystal blocks) */}
            <Rect x={240} y={118} width={160} height={28} fill="#334155" cornerRadius={10} />
            <Rect x={210} y={102} width={220} height={22} fill="#475569" cornerRadius={10} />
            {/* Crystal Shield Slot */}
            <Circle
              x={320}
              y={56}
              radius={34}
              fill={selectedId ? '#0284C7' : '#38BDF8'}
              stroke="#FFFFFF"
              strokeWidth={4}
            />
            <Text
              x={190}
              y={48}
              width={260}
              align="center"
              text={
                selectedId
                  ? locale === 'vi'
                    ? 'ĐÃ RÈN KHIÊN!'
                    : 'KEY FORGED!'
                  : locale === 'vi'
                    ? 'CHẠM CHÌA KHÓA KHIÊN'
                    : 'TAP A SHIELD KEY'
              }
              fontSize={14}
              fontStyle="bold"
              fill="#FFFFFF"
            />
            {/* Hacker Brute-Force Meter (neutral sky-blue while awaiting server verdict) */}
            <Rect x={24} y={20} width={190} height={28} fill="#0F172A" cornerRadius={10} />
            <Rect
              x={28}
              y={24}
              width={selectedId ? 95 : 150}
              height={20}
              fill={selectedId ? '#38BDF8' : '#F43F5E'}
              cornerRadius={8}
            />
            <Text
              x={28}
              y={54}
              text={locale === 'vi' ? 'Máy dò mật khẩu' : 'Hacker Meter'}
              fontSize={13}
              fontStyle="bold"
              fill="#BAE6FD"
            />
            {/* Interactive 2D Crystal Blocks (non-overlapping at y=164, height=48) */}
            {round.forgeOptions.map((opt, idx) => {
              const bx = 24 + idx * 152;
              const isSelected = selectedId === opt.choice_id;
              return (
                <Group
                  key={opt.choice_id}
                  x={bx}
                  y={164}
                  onClick={() => handleSelect(opt.choice_id)}
                  onTap={() => handleSelect(opt.choice_id)}
                >
                  <Rect
                    width={140}
                    height={48}
                    fill={isSelected ? '#0284C7' : '#F8FAFC'}
                    stroke={isSelected ? '#FFFFFF' : '#38BDF8'}
                    strokeWidth={3}
                    cornerRadius={12}
                  />
                  <Text
                    x={8}
                    y={16}
                    width={124}
                    align="center"
                    text={opt.label}
                    fontSize={13}
                    fontStyle="bold"
                    fill={isSelected ? '#FFFFFF' : '#0F172A'}
                  />
                </Group>
              );
            })}
          </Layer>
        </Stage>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {round.forgeOptions.map((opt) => (
          <ChunkyButton
            key={opt.choice_id}
            variant={selectedId === opt.choice_id ? 'emerald' : 'slate'}
            disabled={disabled}
            onClick={() => handleSelect(opt.choice_id)}
            data-testid={`choice-${opt.choice_id}`}
            className="w-full justify-start px-4"
          >
            <ForgeIcon icon={opt.icon} />
            <span className="font-mono text-base">{opt.label}</span>
          </ChunkyButton>
        ))}
      </div>
    </div>
  );
}
