'use client';

import { ShieldCheck, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { AppHeader } from '@/components/ui/AppHeader';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useLocale } from '@/lib/i18n/LocaleProvider';

export default function HomePage() {
  const { locale, t } = useLocale();

  const mascotLines =
    locale === 'vi'
      ? (['Chào mừng đến CyberScout!', 'Học bảo vệ mình trên mạng qua game 2D vui nhộn!'] as const)
      : (['Welcome to CyberScout!', 'Master online safety through playful 2D squad games!'] as const);

  return (
    <div className="min-h-screen bg-sky-50">
      <AppHeader />
      <main className="mx-auto flex max-w-3xl flex-col items-center justify-center px-4 py-12">
        <div className="w-full space-y-6 rounded-3xl border-4 border-sky-200 bg-white p-6 shadow-lg sm:p-10">
          <div className="flex items-center justify-center gap-3 text-sky-700">
            <ShieldCheck className="h-10 w-10" />
            <h1 className="text-4xl font-black tracking-tight text-sky-950">CyberScout</h1>
          </div>

          <p className="text-center text-base font-bold text-slate-600">{t.brandTagline}</p>

          <MascotDialogue lines={mascotLines} mood="cheer" />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link href="/register" className="block">
              <ChunkyButton variant="emerald" className="w-full py-4 text-lg" data-testid="home-register-cta">
                <Sparkles className="h-5 w-5" />
                <span>{t.register}</span>
              </ChunkyButton>
            </Link>
            <Link href="/login" className="block">
              <ChunkyButton variant="sky" className="w-full py-4 text-lg" data-testid="home-login-cta">
                <span>{t.login}</span>
              </ChunkyButton>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
