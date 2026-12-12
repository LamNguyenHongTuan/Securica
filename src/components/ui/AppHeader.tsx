'use client';

import { Globe, LogOut, Shield, Volume2, VolumeX } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { useSound } from '@/components/ui/SoundProvider';
import { useLocale } from '@/lib/i18n/LocaleProvider';

interface AppHeaderProps {
  username?: string | null;
}

export function AppHeader({ username }: AppHeaderProps) {
  const { locale, toggleLocale, t } = useLocale();
  const { muted, toggleMute } = useSound();
  const router = useRouter();

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  }

  return (
    <header className="sticky top-0 z-30 border-b-4 border-sky-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <Link
          href={username ? '/lobby' : '/'}
          className="inline-flex min-h-12 min-w-12 items-center gap-2 rounded-2xl px-2 py-1 text-xl font-black text-sky-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-300"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500 text-white shadow-sm">
            <Shield className="h-6 w-6" />
          </span>
          <span>CyberScout</span>
        </Link>

        <div className="flex items-center gap-2">
          {username ? (
            <span
              data-testid="header-username"
              className="hidden min-h-12 items-center rounded-2xl border-2 border-sky-200 bg-sky-50 px-3 text-sm font-extrabold text-sky-900 sm:inline-flex"
            >
              {username}
            </span>
          ) : null}

          <ChunkyButton
            variant="slate"
            onClick={toggleMute}
            aria-label={muted ? t.unmuteLabel : t.muteLabel}
            data-testid="sound-toggle"
            className="px-3"
          >
            {muted ? <VolumeX className="h-5 w-5 text-rose-500" /> : <Volume2 className="h-5 w-5 text-sky-600" />}
          </ChunkyButton>

          <ChunkyButton
            variant="amber"
            onClick={toggleLocale}
            aria-label={t.switchLangLabel}
            data-testid="locale-toggle"
            className="px-3"
          >
            <Globe className="h-5 w-5" />
            <span className="uppercase">{locale}</span>
          </ChunkyButton>

          {username ? (
            <ChunkyButton
              variant="slate"
              onClick={handleLogout}
              data-testid="logout-button"
              className="px-3"
            >
              <LogOut className="h-5 w-5" />
              <span className="hidden sm:inline">{t.logout}</span>
            </ChunkyButton>
          ) : null}
        </div>
      </div>
    </header>
  );
}
