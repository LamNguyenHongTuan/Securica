'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RoomExperience } from '@/components/room/RoomExperience';
import { AppHeader } from '@/components/ui/AppHeader';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import type { AuthUserResponse, RoomSnapshot } from '@/types/game';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { t } = useLocale();
  const roomCode = params?.code ?? '';

  const [user, setUser] = useState<AuthUserResponse | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);

  useEffect(() => {
    let active = true;

    async function loadRoom() {
      const meRes = await fetch('/api/auth/me');
      if (meRes.status === 401) {
        router.push('/login');
        return;
      }
      if (!meRes.ok) {
        router.push('/lobby');
        return;
      }
      const meData = (await meRes.json()) as AuthUserResponse;

      const roomRes = await fetch(`/api/rooms/${roomCode}`);
      if (!roomRes.ok) {
        router.push('/lobby');
        return;
      }
      const roomData = (await roomRes.json()) as { room: RoomSnapshot };

      if (active) {
        setUser(meData);
        setRoom(roomData.room);
      }
    }

    if (roomCode) {
      void loadRoom();
    }

    return () => {
      active = false;
    };
  }, [roomCode, router]);

  if (!user || !room) {
    return (
      <div className="min-h-screen bg-sky-50">
        <AppHeader />
        <main className="mx-auto max-w-xl p-8 text-center font-extrabold text-sky-800">
          {t.loadingText}
        </main>
      </div>
    );
  }

  return (
    <RoomExperience
      initialRoom={room}
      currentUserId={user.userId}
      currentUsername={user.username}
    />
  );
}
