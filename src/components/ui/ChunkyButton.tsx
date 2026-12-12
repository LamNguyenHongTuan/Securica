'use client';

import { motion } from 'framer-motion';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useSound } from '@/components/ui/SoundProvider';

export type ChunkyVariant = 'sky' | 'emerald' | 'amber' | 'rose' | 'slate';

const VARIANT_CLASSES: Record<ChunkyVariant, string> = {
  sky: 'bg-sky-500 hover:bg-sky-400 border-sky-700 text-white',
  emerald: 'bg-emerald-500 hover:bg-emerald-400 border-emerald-700 text-white',
  amber: 'bg-amber-400 hover:bg-amber-300 border-amber-600 text-slate-900',
  rose: 'bg-rose-500 hover:bg-rose-400 border-rose-700 text-white',
  slate: 'bg-white hover:bg-sky-50 border-sky-300 text-slate-800',
};

interface ChunkyButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChunkyVariant;
  children: ReactNode;
  silent?: boolean;
}

/**
 * Tactile 2D rounded button enforcing >= 48px x 48px touch targets (`min-h-12 min-w-12`).
 */
export function ChunkyButton({
  variant = 'sky',
  className = '',
  children,
  silent = false,
  onClick,
  disabled,
  type = 'button',
  ...rest
}: ChunkyButtonProps) {
  const { playCue } = useSound();

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.97, y: 2 }}
      transition={{ type: 'spring', stiffness: 450, damping: 24 }}
      onClick={(event) => {
        if (!silent && !disabled) {
          playCue('tap');
        }
        onClick?.(event);
      }}
      className={[
        'inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-2xl border-2 border-b-4 px-5 py-3 text-base font-extrabold tracking-tight transition-colors select-none cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-300',
        'disabled:cursor-not-allowed disabled:opacity-55',
        VARIANT_CLASSES[variant],
        className,
      ].join(' ')}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.button>
  );
}
