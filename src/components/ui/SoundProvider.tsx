'use client';

import { Howler } from 'howler';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

const MUTE_STORAGE_KEY = 'cyberscout_muted';

export type SoundCue = 'tap' | 'success' | 'oops' | 'emote' | 'fanfare';

interface SoundContextValue {
  muted: boolean;
  toggleMute: () => void;
  playCue: (cue: SoundCue) => void;
}

const SoundContext = createContext<SoundContextValue | null>(null);

function playToneSequence(notes: Array<{ freq: number; duration: number; delay: number; type: OscillatorType }>): void {
  const ctx = Howler.ctx;
  if (!ctx) {
    return;
  }

  if (ctx.state === 'suspended') {
    void ctx.resume();
  }

  const baseTime = ctx.currentTime;
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.type;
    osc.frequency.setValueAtTime(note.freq, baseTime + note.delay);

    gain.gain.setValueAtTime(0.001, baseTime + note.delay);
    gain.gain.exponentialRampToValueAtTime(0.08, baseTime + note.delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, baseTime + note.delay + note.duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(baseTime + note.delay);
    osc.stop(baseTime + note.delay + note.duration + 0.02);
  }
}

export function SoundProvider({ children }: { children: ReactNode }) {
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(MUTE_STORAGE_KEY);
      if (saved === 'true') {
        setMuted(true);
        Howler.mute(true);
      }
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      Howler.mute(next);
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage access errors.
      }
      return next;
    });
  }, []);

  const playCue = useCallback(
    (cue: SoundCue) => {
      if (muted) {
        return;
      }

      try {
        switch (cue) {
          case 'tap':
            playToneSequence([{ freq: 520, duration: 0.07, delay: 0, type: 'sine' }]);
            break;
          case 'emote':
            playToneSequence([
              { freq: 587, duration: 0.08, delay: 0, type: 'triangle' },
              { freq: 784, duration: 0.1, delay: 0.07, type: 'triangle' },
            ]);
            break;
          case 'success':
            playToneSequence([
              { freq: 523.25, duration: 0.1, delay: 0, type: 'triangle' },
              { freq: 659.25, duration: 0.1, delay: 0.08, type: 'triangle' },
              { freq: 783.99, duration: 0.16, delay: 0.16, type: 'triangle' },
            ]);
            break;
          case 'oops':
            playToneSequence([
              { freq: 330, duration: 0.12, delay: 0, type: 'sawtooth' },
              { freq: 247, duration: 0.16, delay: 0.11, type: 'sawtooth' },
            ]);
            break;
          case 'fanfare':
            playToneSequence([
              { freq: 523.25, duration: 0.12, delay: 0, type: 'triangle' },
              { freq: 659.25, duration: 0.12, delay: 0.1, type: 'triangle' },
              { freq: 783.99, duration: 0.12, delay: 0.2, type: 'triangle' },
              { freq: 1046.5, duration: 0.26, delay: 0.3, type: 'triangle' },
            ]);
            break;
        }
      } catch {
        // Audio playback must never break gameplay.
      }
    },
    [muted]
  );

  const value = useMemo<SoundContextValue>(
    () => ({ muted, toggleMute, playCue }),
    [muted, toggleMute, playCue]
  );

  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>;
}

export function useSound(): SoundContextValue {
  const ctx = useContext(SoundContext);
  if (!ctx) {
    throw new Error('useSound must be used inside SoundProvider');
  }
  return ctx;
}
