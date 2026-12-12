'use client';

import { AlertTriangle, ShieldCheck } from 'lucide-react';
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

  const envSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const isProd = process.env.NODE_ENV === 'production';
  const siteKey = envSiteKey ?? (!isProd ? TEST_SITE_KEY : '');
  const allowTestFallback = !isProd || envSiteKey === TEST_SITE_KEY;
  const isOfficialTestKey = siteKey === TEST_SITE_KEY;
  const isMissingInProd = isProd && siteKey.length === 0;

  useEffect(() => {
    setVerifiedTest(false);
    onTokenChange('');
  }, [resetSignal, onTokenChange]);

  useEffect(() => {
    if (isMissingInProd || !siteKey) {
      return;
    }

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
          if (allowTestFallback && isOfficialTestKey) {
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
          if (allowTestFallback && isOfficialTestKey && !cancelled) {
            setUseTestFallback(true);
          }
        };
        document.head.appendChild(script);
      }

      if (allowTestFallback && isOfficialTestKey) {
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
  }, [siteKey, isMissingInProd, allowTestFallback, isOfficialTestKey, onTokenChange, resetSignal]);

  if (isMissingInProd) {
    return (
      <div
        role="alert"
        data-testid="turnstile-missing-config"
        className="flex min-h-12 items-center gap-2 rounded-2xl border-2 border-rose-300 bg-rose-50 p-3 text-sm font-bold text-rose-800"
      >
        <AlertTriangle className="h-5 w-5 shrink-0" />
        <span>{t.turnstileMissingConfig}</span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/70 p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-sky-900">
        {t.turnstileLabel}
      </p>

      {useTestFallback && allowTestFallback && isOfficialTestKey ? (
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
