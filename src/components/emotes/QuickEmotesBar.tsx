'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Award, HelpCircle, PartyPopper, Shield, Users } from 'lucide-react';
import { useState } from 'react';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { useSound } from '@/components/ui/SoundProvider';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import { EMOTE_METADATA, QUICK_EMOTES, type QuickEmoteId } from '@/types/game';

export interface ReceivedEmote {
  id: string;
  userId: string;
  username: string;
  emoteId: QuickEmoteId;
  sentAt: string;
}

interface QuickEmotesBarProps {
  roomCode: string;
  recentEmotes: ReceivedEmote[];
}

function EmoteIcon({ emoteId }: { emoteId: QuickEmoteId }) {
  switch (emoteId) {
    case 'EMOTE_1':
      return <Shield className="h-5 w-5 text-sky-600" />;
    case 'EMOTE_2':
      return <Award className="h-5 w-5 text-emerald-600" />;
    case 'EMOTE_3':
      return <AlertTriangle className="h-5 w-5 text-amber-600" />;
    case 'EMOTE_4':
      return <Users className="h-5 w-5 text-indigo-600" />;
    case 'EMOTE_5':
      return <HelpCircle className="h-5 w-5 text-violet-600" />;
    case 'EMOTE_6':
      return <PartyPopper className="h-5 w-5 text-rose-500" />;
  }
}

export function QuickEmotesBar({ roomCode, recentEmotes }: QuickEmotesBarProps) {
  const { locale, t } = useLocale();
  const { playCue } = useSound();
  const [cooldown, setCooldown] = useState(false);

  async function handleSendEmote(emoteId: QuickEmoteId) {
    if (cooldown) return;
    setCooldown(true);
    playCue('emote');

    try {
      await fetch(`/api/rooms/${roomCode}/emote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emoteId }),
      });
    } finally {
      setTimeout(() => setCooldown(false), 2000);
    }
  }

  return (
    <section
      aria-label={t.quickEmotesTitle}
      data-testid="quick-emotes-bar"
      className="rounded-3xl border-4 border-sky-200 bg-white p-4 shadow-sm"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-black uppercase tracking-wide text-sky-900">
          {t.quickEmotesTitle}
        </h2>
        <div className="flex min-h-8 flex-wrap items-center gap-1.5" data-testid="emote-feed">
          <AnimatePresence>
            {recentEmotes.slice(-3).map((item) => (
              <motion.span
                key={item.id}
                initial={{ opacity: 0, scale: 0.8, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.8 }}
                className="inline-flex items-center gap-1 rounded-full border-2 border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-extrabold text-sky-900"
              >
                <EmoteIcon emoteId={item.emoteId} />
                <span>{item.username}:</span>
                <span>{EMOTE_METADATA[item.emoteId].label[locale]}</span>
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
        {QUICK_EMOTES.map((emoteId) => {
          const meta = EMOTE_METADATA[emoteId];
          return (
            <ChunkyButton
              key={emoteId}
              variant="slate"
              silent
              disabled={cooldown}
              onClick={() => void handleSendEmote(emoteId)}
              aria-label={meta.ariaLabel[locale]}
              data-testid={`emote-btn-${emoteId}`}
              className="w-full px-2 text-xs sm:text-sm"
            >
              <EmoteIcon emoteId={emoteId} />
              <span className="truncate">{meta.label[locale]}</span>
            </ChunkyButton>
          );
        })}
      </div>
    </section>
  );
}
