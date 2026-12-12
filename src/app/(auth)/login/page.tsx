'use client';

import { LogIn } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AppHeader } from '@/components/ui/AppHeader';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useLocale } from '@/lib/i18n/LocaleProvider';

export default function LoginPage() {
  const { t } = useLocale();
  const router = useRouter();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setErrorMsg(body.message ?? t.genericError);
        return;
      }

      router.push('/lobby');
    } catch {
      setErrorMsg(t.genericError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-sky-50">
      <AppHeader />

      <main className="mx-auto max-w-md px-4 py-8">
        <div className="space-y-5 rounded-3xl border-4 border-sky-200 bg-white p-6 shadow-lg">
          <h1 className="text-center text-2xl font-black text-sky-950">{t.login}</h1>

          <MascotDialogue lines={[t.zeroPiiReminderLine1, t.zeroPiiReminderLine2]} />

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
              <label htmlFor="login-username" className="mb-1 block text-sm font-extrabold text-slate-700">
                {t.usernameLabel}
              </label>
              <input
                id="login-username"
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
              <label htmlFor="login-password" className="mb-1 block text-sm font-extrabold text-slate-700">
                {t.passwordLabel}
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                required
                minLength={8}
                maxLength={72}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.passwordPlaceholder}
                className="min-h-12 w-full rounded-2xl border-2 border-sky-200 bg-sky-50/40 px-4 text-base font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <ChunkyButton
              type="submit"
              variant="sky"
              disabled={submitting}
              data-testid="login-submit-btn"
              className="w-full py-3.5 text-lg"
            >
              <LogIn className="h-5 w-5" />
              <span>{t.submitLogin}</span>
            </ChunkyButton>
          </form>

          <Link
            href="/register"
            className="flex min-h-12 items-center justify-center text-sm font-extrabold text-sky-700 underline-offset-4 hover:underline"
          >
            {t.switchToRegister}
          </Link>
        </div>
      </main>
    </div>
  );
}
