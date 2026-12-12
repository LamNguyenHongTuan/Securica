'use client';

import { motion } from 'framer-motion';
import { ShieldCheck, Zap } from 'lucide-react';
import { useState } from 'react';
import { Circle, Layer, Rect, Stage, Text } from 'react-konva';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import type { CyberBossRushClientPayload } from '@/types/game';

interface CyberBossRushProps {
  round: CyberBossRushClientPayload;
  liveBossHpPercent?: number;
  disabled: boolean;
  onSubmitChoice: (choiceId: string) => void;
}

export default function CyberBossRush({
  round,
  liveBossHpPercent,
  disabled,
  onSubmitChoice,
}: CyberBossRushProps) {
  const { pickLines, pickText, t } = useLocale();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const hpPercent = Math.max(0, Math.min(100, liveBossHpPercent ?? round.bossHpPercent));

  function handleSelect(choiceId: string) {
    if (disabled) return;
    setSelectedId(choiceId);
    onSubmitChoice(choiceId);
  }

  return (
    <div className="space-y-4" data-testid="minigame-cyber-boss-rush">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-rose-300 bg-rose-50 px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-rose-800">
          <Zap className="h-4 w-4" />
          <span>{t.bossFinaleBadge}</span>
        </span>
        <span className="text-xs font-extrabold text-rose-900" data-testid="boss-hp-value">
          {t.bossHpLabel}: {hpPercent}%
        </span>
      </div>

      {/* Live Server-Driven Boss HP Bar */}
      <div className="h-5 w-full overflow-hidden rounded-full border-2 border-rose-300 bg-rose-100">
        <motion.div
          className="h-full bg-rose-500"
          initial={{ width: `${round.bossHpPercent}%` }}
          animate={{ width: `${hpPercent}%` }}
          transition={{ type: 'spring', stiffness: 220, damping: 22 }}
          data-testid="boss-hp-bar"
        />
      </div>

      <MascotDialogue lines={pickLines(round.promptLines)} mood="alert" />

      <div className="overflow-hidden rounded-3xl border-4 border-rose-200 bg-slate-900 p-2 shadow-inner">
        <Stage width={640} height={210} className="mx-auto max-w-full">
          <Layer>
            <Rect x={0} y={0} width={640} height={210} fill="#1E1B4B" cornerRadius={20} />

            {/* Glitch-Bot 9000 Boss Sprite */}
            <Rect
              x={250}
              y={32}
              width={140}
              height={118}
              fill={hpPercent <= 35 ? '#F59E0B' : '#E11D48'}
              stroke="#FFFFFF"
              strokeWidth={4}
              cornerRadius={22}
            />
            <Circle x={292} y={78} radius={12} fill="#FEF08A" />
            <Circle x={348} y={78} radius={12} fill="#FEF08A" />
            <Rect x={286} y={110} width={68} height={14} fill="#0F172A" cornerRadius={6} />
            <Text
              x={190}
              y={162}
              width={260}
              align="center"
              text={`${round.bossName} — ${pickText(round.bossAttack.attackLabel)}`}
              fontSize={14}
              fontStyle="bold"
              fill="#FDE047"
            />
          </Layer>
        </Stage>
      </div>

      <p className="text-center text-xs font-extrabold text-indigo-800">{t.squadSynergyTip}</p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {round.counterShields.map((shield) => (
          <ChunkyButton
            key={shield.choice_id}
            variant={selectedId === shield.choice_id ? 'emerald' : 'sky'}
            disabled={disabled}
            onClick={() => handleSelect(shield.choice_id)}
            data-testid={`choice-${shield.choice_id}`}
            className="w-full"
          >
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <span>{pickText(shield.label)}</span>
          </ChunkyButton>
        ))}
      </div>
    </div>
  );
}
