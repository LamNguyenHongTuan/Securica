'use client';

import { motion } from 'framer-motion';
import type { ShortLines } from '@/types/game';

interface MascotDialogueProps {
  lines: ShortLines;
  mood?: 'happy' | 'alert' | 'cheer';
  testId?: string;
}

/**
 * Expressive 2D SVG CyberScout Owl mascot paired with a strictly <= 2-line speech bubble.
 */
export function MascotDialogue({ lines, mood = 'happy', testId = 'mascot-dialogue' }: MascotDialogueProps) {
  const ringColor =
    mood === 'alert'
      ? 'border-rose-300 bg-rose-50'
      : mood === 'cheer'
        ? 'border-emerald-300 bg-emerald-50'
        : 'border-sky-300 bg-white';

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      className="flex items-center gap-3"
      data-testid={testId}
    >
      <div
        aria-hidden="true"
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-4 border-sky-300 bg-sky-100 shadow-sm"
      >
        <svg viewBox="0 0 64 64" className="h-11 w-11">
          <circle cx="32" cy="34" r="22" fill="#0284C7" />
          <circle cx="24" cy="30" r="7" fill="#FFFFFF" />
          <circle cx="40" cy="30" r="7" fill="#FFFFFF" />
          <circle cx="24" cy="30" r="3.5" fill="#0F172A" />
          <circle cx="40" cy="30" r="3.5" fill="#0F172A" />
          <polygon points="32,34 27,40 37,40" fill="#FBBF24" />
          <path d="M18 17 L24 23 L14 24 Z" fill="#0369A1" />
          <path d="M46 17 L40 23 L50 24 Z" fill="#0369A1" />
        </svg>
      </div>

      <div
        className={[
          'flex-1 rounded-2xl border-2 border-b-4 px-4 py-2.5 shadow-sm',
          ringColor,
        ].join(' ')}
      >
        <p className="line-clamp-2 text-sm font-bold leading-snug text-slate-800 sm:text-base">
          {lines[0]}
          {lines[1] ? (
            <>
              <br />
              {lines[1]}
            </>
          ) : null}
        </p>
      </div>
    </motion.div>
  );
}
