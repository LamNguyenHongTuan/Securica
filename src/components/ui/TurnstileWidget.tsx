'use client';

import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { useLocale } from '@/lib/i18n/LocaleProvider';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      remove: (widgetId: string) => void;
    };
  }
}

const TEST_SITE_KEY = '1x00000000000000000000AA';

interface TurnstileWidgetProps {
  onTokenChange: (token: string) => void;
  resetSignal?: number;
}

export function TurnstileWidget({ onTokenChange, resetSignal = 0 }: TurnstileWidgetProps) {
  const { t } = useLocale();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [verifiedTest, setVerifiedTest] = useState(false);
  const [useTestFallback, setUseTestFallback] = useState(false);

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? TEST_SITE_KEY;
  const isOfficialTestKey = siteKey === TEST_SITE_KEY;

  useEffect(() => {
    setVerifiedTest(false);
    onTokenChange('');
  }, [resetSignal, onTokenChange]);

  useEffect(() => {
    let cancelled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const mountWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) {
        return false;
      }
      if (widgetIdRef.current) {
        window.turnstile.remove(widgetIdRef.current);
      }
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        callback: (token) => onTokenChange(token),
        'expired-callback': () => onTokenChange(''),
        'error-callback': () => {
          if (isOfficialTestKey) {
            setUseTestFallback(true);
          } else {
            onTokenChange('');
          }
        },
      });
      return true;
    };

    if (!mountWidget()) {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
      );

      if (!existingScript) {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.onload = () => {
          mountWidget();
        };
        script.onerror = () => {
          if (isOfficialTestKey && !cancelled) {
            setUseTestFallback(true);
          }
        };
        document.head.appendChild(script);
      }

      if (isOfficialTestKey) {
        fallbackTimer = setTimeout(() => {
          if (!cancelled && !window.turnstile) {
            setUseTestFallback(true);
          }
        }, 1200);
      }
    }

    return () => {
      cancelled = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
      }
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, isOfficialTestKey, onTokenChange, resetSignal]);

  return (
    <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/70 p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-sky-900">
        {t.turnstileLabel}
      </p>

      {useTestFallback && isOfficialTestKey ? (
        <ChunkyButton
          variant={verifiedTest ? 'emerald' : 'slate'}
          className="w-full"
          data-testid="turnstile-test-verify"
          onClick={() => {
            setVerifiedTest(true);
            onTokenChange('test-turnstile-pass');
          }}
        >
          <ShieldCheck className="h-5 w-5" />
          <span>{verifiedTest ? t.humanVerified : t.testHumanVerify}</span>
        </ChunkyButton>
      ) : (
        <div ref={containerRef} className="min-h-16" data-testid="turnstile-container" />
      )}
    </div>
  );
}
