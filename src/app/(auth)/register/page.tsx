'use client';

import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AppHeader } from '@/components/ui/AppHeader';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { TurnstileWidget } from '@/components/ui/TurnstileWidget';
import { useLocale } from '@/lib/i18n/LocaleProvider';

export default function RegisterPage() {
  const { t } = useLocale();
  const router = useRouter();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resetCounter, setResetCounter] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          turnstileToken,
        }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setErrorMsg(body.message ?? t.genericError);
        setResetCounter((c) => c + 1);
        return;
      }

      router.push('/lobby');
    } catch {
      setErrorMsg(t.genericError);
      setResetCounter((c) => c + 1);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-sky-50">
      <AppHeader />

      <main className="mx-auto max-w-md px-4 py-8">
        <div className="space-y-5 rounded-3xl border-4 border-sky-200 bg-white p-6 shadow-lg">
          <h1 className="text-center text-2xl font-black text-sky-950">{t.register}</h1>

          <MascotDialogue
            lines={[t.zeroPiiReminderLine1, t.zeroPiiReminderLine2]}
            mood="happy"
          />

          {errorMsg ? (
            <div
              role="alert"
              data-testid="auth-error"
              className="rounded-2xl border-2 border-rose-300 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800"
            >
              {errorMsg}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="register-username" className="mb-1 block text-sm font-extrabold text-slate-700">
                {t.usernameLabel}
              </label>
              <input
                id="register-username"
                name="username"
                type="text"
                required
                minLength={3}
                maxLength={20}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t.usernamePlaceholder}
                className="min-h-12 w-full rounded-2xl border-2 border-sky-200 bg-sky-50/40 px-4 text-base font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="register-password" className="mb-1 block text-sm font-extrabold text-slate-700">
                {t.passwordLabel}
              </label>
              <input
                id="register-password"
                name="password"
                type="password"
                required
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.passwordPlaceholder}
                className="min-h-12 w-full rounded-2xl border-2 border-sky-200 bg-sky-50/40 px-4 text-base font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <TurnstileWidget onTokenChange={setTurnstileToken} resetSignal={resetCounter} />

            <ChunkyButton
              type="submit"
              variant="emerald"
              disabled={submitting || !turnstileToken}
              data-testid="register-submit-btn"
              className="w-full py-3.5 text-lg"
            >
              <UserPlus className="h-5 w-5" />
              <span>{t.submitRegister}</span>
            </ChunkyButton>
          </form>

          <Link
            href="/login"
            className="flex min-h-12 items-center justify-center text-sm font-extrabold text-sky-700 underline-offset-4 hover:underline"
          >
            {t.switchToLogin}
          </Link>
        </div>
      </main>
    </div>
  );
}
