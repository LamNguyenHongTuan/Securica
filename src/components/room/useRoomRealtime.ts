'use client';

import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import type { RealtimeAuthResponse, RoomRealtimeEvent } from '@/types/game';

const REALTIME_RENEWAL_INTERVAL_MS = 4 * 60 * 1000; // 4 minutes (before 5m JWT expiry)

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
    let supabaseClient: SupabaseClient | null = null;
    let renewalTimer: ReturnType<typeof setInterval> | null = null;

    const cleanupChannel = () => {
      if (renewalTimer) {
        clearInterval(renewalTimer);
        renewalTimer = null;
      }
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

    async function fetchRealtimeAuth(): Promise<RealtimeAuthResponse | null> {
      const authRes = await fetch('/api/realtime/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomCode }),
      });

      if (authRes.status === 403 || authRes.status === 401) {
        if (!isDisposed) setAuthForbidden(true);
        return null;
      }
      if (!authRes.ok) {
        return null;
      }

      return (await authRes.json()) as RealtimeAuthResponse;
    }

    async function connectRealtime() {
      try {
        const authData = await fetchRealtimeAuth();
        if (!authData || isDisposed) {
          return;
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (!supabaseUrl || !supabaseAnonKey || isDisposed) {
          return;
        }

        const client = createClient(supabaseUrl, supabaseAnonKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        });
        supabaseClient = client;

        await client.realtime.setAuth(authData.token);

        const channel = client.channel(authData.topic, {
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

              if (renewalTimer) {
                clearInterval(renewalTimer);
              }
              renewalTimer = setInterval(async () => {
                if (isDisposed) return;
                try {
                  const fresh = await fetchRealtimeAuth();
                  if (fresh && !isDisposed) {
                    await client.realtime.setAuth(fresh.token);
                  }
                } catch {
                  // Transient renewal errors will retry on next interval or fallback polling.
                }
              }, REALTIME_RENEWAL_INTERVAL_MS);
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
