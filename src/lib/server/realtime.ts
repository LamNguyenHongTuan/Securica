import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SignJWT } from 'jose';
import { getServerEnv, requireServerSecret } from '@/lib/env';
import type { RoomRealtimeEvent } from '@/types/game';

const REALTIME_TOKEN_TTL = '5m';

let cachedSupabaseAdmin: SupabaseClient | null = null;

function getSupabaseAdminClient(): SupabaseClient | null {
  if (cachedSupabaseAdmin) {
    return cachedSupabaseAdmin;
  }

  const env = getServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  cachedSupabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedSupabaseAdmin;
}

/**
 * Mints a 5-minute HS256 Supabase Realtime JWT (`role: 'authenticated'`, `aud: 'authenticated'`)
 * scoped to the authenticated userId so RLS `public.is_room_member(realtime.topic(), auth.jwt() ->> 'sub')`
 * prevents cross-room IDOR.
 */
export async function mintShortLivedRealtimeJwt(
  userId: string,
  roomCode: string
): Promise<{ token: string; topic: string; expiresAt: string }> {
  const jwtSecret = requireServerSecret('SUPABASE_JWT_SECRET');
  const encodedSecret = new TextEncoder().encode(jwtSecret);
  const expiresAtDate = new Date(Date.now() + 5 * 60 * 1000);

  const token = await new SignJWT({
    role: 'authenticated',
    aud: 'authenticated',
    room_code: roomCode,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(REALTIME_TOKEN_TTL)
    .sign(encodedSecret);

  return {
    token,
    topic: `room:${roomCode}`,
    expiresAt: expiresAtDate.toISOString(),
  };
}

/**
 * Broadcasts an authoritative server event to `room:{code}` via Supabase Realtime HTTP Broadcast.
 * Never exposes service role credentials to clients; fails gracefully if Realtime is unconfigured in test.
 */
export async function broadcastRoomEvent(roomCode: string, event: RoomRealtimeEvent): Promise<void> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return;
  }

  const channel = supabase.channel(`room:${roomCode}`, {
    config: { private: true },
  });

  try {
    await channel.httpSend('room_event', event);
  } catch (error) {
    console.warn(`Realtime broadcast skipped for room:${roomCode}:`, error instanceof Error ? error.message : 'unknown');
  } finally {
    await supabase.removeChannel(channel);
  }
}
