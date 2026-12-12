'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { UI_DICTIONARY, type UiDictionary } from '@/lib/i18n/dictionary';
import {
  DEFAULT_LOCALE,
  LocaleSchema,
  type Locale,
  type LocalizedLines,
  type LocalizedText,
  type ShortLines,
} from '@/types/game';

const LOCALE_STORAGE_KEY = 'cyberscout_locale';

interface LocaleContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: UiDictionary;
  pickText: (value: LocalizedText) => string;
  pickLines: (value: LocalizedLines) => ShortLines;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      const parsed = LocaleSchema.safeParse(saved);
      if (parsed.success) {
        setLocaleState(parsed.data);
        document.documentElement.lang = parsed.data;
      }
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === 'vi' ? 'en' : 'vi');
  }, [locale, setLocale]);

  const pickText = useCallback((value: LocalizedText) => value[locale], [locale]);
  const pickLines = useCallback((value: LocalizedLines) => value[locale], [locale]);

  const contextValue = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: UI_DICTIONARY[locale],
      pickText,
      pickLines,
    }),
    [locale, setLocale, toggleLocale, pickText, pickLines]
  );

  return <LocaleContext.Provider value={contextValue}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used inside LocaleProvider');
  }
  return ctx;
}
