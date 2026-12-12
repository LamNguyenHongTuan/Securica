'use client';

import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import type { RoomRealtimeEvent } from '@/types/game';

interface UseRoomRealtimeParams {
  roomCode: string;
  currentUserId: string;
  currentUsername: string;
  onEvent: (event: RoomRealtimeEvent) => void;
}

export interface RoomRealtimeStatus {
  connected: boolean;
  presentUserIds: string[];
  authForbidden: boolean;
}

export function useRoomRealtime({
  roomCode,
  currentUserId,
  currentUsername,
  onEvent,
}: UseRoomRealtimeParams): RoomRealtimeStatus {
  const [connected, setConnected] = useState(false);
  const [presentUserIds, setPresentUserIds] = useState<string[]>([]);
  const [authForbidden, setAuthForbidden] = useState(false);

  useEffect(() => {
    if (!roomCode || !currentUserId) {
      return;
    }

    let isDisposed = false;
    let activeChannel: RealtimeChannel | null = null;
    let supabaseClient: ReturnType<typeof createClient> | null = null;

    const cleanupChannel = () => {
      if (activeChannel && supabaseClient) {
        const channelToRemove = activeChannel;
        activeChannel = null;
        void supabaseClient.removeChannel(channelToRemove);
      }
    };

    const handlePageHide = () => {
      cleanupChannel();
    };
    window.addEventListener('pagehide', handlePageHide);

    async function connectRealtime() {
      try {
        const authRes = await fetch('/api/realtime/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomCode }),
        });

        if (authRes.status === 403 || authRes.status === 401) {
          if (!isDisposed) setAuthForbidden(true);
          return;
        }
        if (!authRes.ok) {
          return;
        }

        const authData = (await authRes.json()) as { token: string; topic: string };
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (!supabaseUrl || !supabaseAnonKey || isDisposed) {
          return;
        }

        supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        });

        await supabaseClient.realtime.setAuth(authData.token);

        const channel = supabaseClient.channel(authData.topic, {
          config: {
            private: true,
            presence: { key: currentUserId },
          },
        });
        activeChannel = channel;

        channel
          .on('broadcast', { event: 'room_event' }, ({ payload }) => {
            if (!isDisposed && payload && typeof payload === 'object') {
              onEvent(payload as RoomRealtimeEvent);
            }
          })
          .on('presence', { event: 'sync' }, () => {
            if (isDisposed) return;
            const state = channel.presenceState();
            setPresentUserIds(Object.keys(state));
          })
          .subscribe((status) => {
            if (isDisposed) return;
            if (status === 'SUBSCRIBED') {
              setConnected(true);
              void channel.track({
                userId: currentUserId,
                username: currentUsername,
              });
            } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
              setConnected(false);
            }
          });
      } catch {
        if (!isDisposed) {
          setConnected(false);
        }
      }
    }

    void connectRealtime();

    return () => {
      isDisposed = true;
      window.removeEventListener('pagehide', handlePageHide);
      cleanupChannel();
    };
  }, [roomCode, currentUserId, currentUsername, onEvent]);

  return { connected, presentUserIds, authForbidden };
}
