'use client';

import { Award, DoorOpen, PlusCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { AppHeader } from '@/components/ui/AppHeader';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { TurnstileWidget } from '@/components/ui/TurnstileWidget';
import { BADGE_LABELS } from '@/lib/i18n/dictionary';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import type { BadgeId } from '@/types/game';

interface MeData {
  userId: string;
  username: string;
  badges: BadgeId[];
}

export default function LobbyPage() {
  const { locale, t } = useLocale();
  const router = useRouter();

  const [me, setMe] = useState<MeData | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resetCounter, setResetCounter] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadMe() {
      const res = await fetch('/api/auth/me');
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as MeData;
      if (active) setMe(data);
    }
    void loadMe();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleCreateRoom() {
    setErrorMsg(null);
    setBusy(true);

    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turnstileToken }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setErrorMsg(body.message ?? t.genericError);
        setResetCounter((c) => c + 1);
        return;
      }

      const data = (await res.json()) as { code: string };
      router.push(`/room/${data.code}`);
    } catch {
      setErrorMsg(t.genericError);
      setResetCounter((c) => c + 1);
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setBusy(true);

    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: roomCodeInput.trim() }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setErrorMsg(body.message ?? t.genericError);
        return;
      }

      router.push(`/room/${roomCodeInput.trim()}`);
    } catch {
      setErrorMsg(t.genericError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-sky-50">
      <AppHeader username={me?.username ?? null} />

      <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
        <div className="rounded-3xl border-4 border-sky-200 bg-white p-6 shadow-sm">
          <h1 className="mb-3 text-2xl font-black text-sky-950">{t.lobbyTitle}</h1>
          <MascotDialogue lines={[t.lobbySubtitle]} />
        </div>

        {errorMsg ? (
          <div
            role="alert"
            data-testid="lobby-error"
            className="rounded-2xl border-2 border-rose-300 bg-rose-50 px-4 py-3 font-bold text-rose-800"
          >
            {errorMsg}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Create 4-digit Room */}
          <section className="space-y-4 rounded-3xl border-4 border-emerald-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-emerald-900">{t.createRoomBtn}</h2>
            <TurnstileWidget onTokenChange={setTurnstileToken} resetSignal={resetCounter} />
            <ChunkyButton
              variant="emerald"
              disabled={busy || !turnstileToken || !me}
              onClick={handleCreateRoom}
              data-testid="create-room-btn"
              className="w-full py-3.5 text-lg"
            >
              <PlusCircle className="h-5 w-5" />
              <span>{t.createRoomBtn}</span>
            </ChunkyButton>
          </section>

          {/* Join 4-digit Room */}
          <section className="space-y-4 rounded-3xl border-4 border-sky-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-sky-900">{t.joinRoomTitle}</h2>
            <form onSubmit={handleJoinRoom} className="space-y-4">
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                required
                aria-label={t.joinRoomTitle}
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder={t.roomCodePlaceholder}
                data-testid="join-room-code-input"
                className="min-h-14 w-full rounded-2xl border-2 border-sky-200 bg-sky-50 px-4 text-center font-mono text-2xl font-black tracking-[0.4em] text-sky-950 focus:border-sky-500 focus:outline-none"
              />
              <ChunkyButton
                type="submit"
                variant="sky"
                disabled={busy || roomCodeInput.length !== 4 || !me}
                data-testid="join-room-btn"
                className="w-full py-3.5 text-lg"
              >
                <DoorOpen className="h-5 w-5" />
                <span>{t.joinRoomBtn}</span>
              </ChunkyButton>
            </form>
          </section>
        </div>

        {/* Badge Cabinet */}
        <section className="rounded-3xl border-4 border-amber-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2 text-lg font-black text-amber-900">
            <Award className="h-6 w-6 text-amber-500" />
            <h2>{t.badgesTitle}</h2>
          </div>

          {me && me.badges.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {me.badges.map((badgeId) => (
                <span
                  key={badgeId}
                  className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm font-extrabold text-amber-900"
                >
                  <Award className="h-4 w-4 text-amber-600" />
                  <span>{BADGE_LABELS[badgeId]?.[locale] ?? badgeId}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm font-bold text-slate-500">{t.noBadgesYet}</p>
          )}
        </section>
      </main>
    </div>
  );
}
