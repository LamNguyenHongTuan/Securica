-- ============================================================================
-- CyberScout Production Security Migration: RLS, Partial Room Index & Realtime
-- ============================================================================

-- 1. Enable Row Level Security on ALL 8 public tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.static_scenarios ENABLE ROW LEVEL SECURITY;

-- 2. Revoke direct table privileges from client-facing Supabase roles
--    All mutations & reads MUST go through Next.js Server APIs.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- 3. Explicit default-deny policies for anon and authenticated roles
CREATE POLICY "deny_all_users"
  ON public.users FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE POLICY "deny_all_sessions"
  ON public.sessions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE POLICY "deny_all_rooms"
  ON public.rooms FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE POLICY "deny_all_room_players"
  ON public.room_players FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE POLICY "deny_all_matches"
  ON public.matches FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE POLICY "deny_all_match_submissions"
  ON public.match_submissions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE POLICY "deny_all_user_badges"
  ON public.user_badges FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE POLICY "deny_all_static_scenarios"
  ON public.static_scenarios FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- 4. Case-insensitive unique username & Active 4-digit Room Code uniqueness
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx
  ON public.users (lower(username));

CREATE UNIQUE INDEX IF NOT EXISTS rooms_active_code_unique_idx
  ON public.rooms (code)
  WHERE status IN ('WAITING', 'IN_PROGRESS');

-- 5. SECURITY DEFINER Room Membership Helper (prevents self-blocking RLS recursion)
CREATE OR REPLACE FUNCTION public.is_room_member(p_topic text, p_user_id text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room_code text;
  v_user_uuid uuid;
BEGIN
  IF p_topic IS NULL OR p_user_id IS NULL THEN
    RETURN false;
  END IF;

  -- Strictly validate topic format `room:{4-digits}`
  IF p_topic !~ '^room:[0-9]{4}$' THEN
    RETURN false;
  END IF;

  -- Strictly validate UUID format before casting
  IF p_user_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;

  v_room_code := substring(p_topic FROM 6);
  v_user_uuid := p_user_id::uuid;

  RETURN EXISTS (
    SELECT 1
    FROM public.room_players rp
    INNER JOIN public.rooms r ON r.id = rp.room_id
    WHERE r.code = v_room_code
      AND rp.user_id = v_user_uuid
      AND r.status IN ('WAITING', 'IN_PROGRESS')
      AND r.expires_at > now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_room_member(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_room_member(text, text) TO authenticated;

-- 6. Supabase Realtime (`realtime.messages`) Anti-IDOR Channel Policies
--    Quick Emotes route through rate-limited Next.js API -> server-side broadcast.
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "room_member_realtime_select"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    extension IN ('broadcast', 'presence')
    AND public.is_room_member(realtime.topic(), auth.jwt() ->> 'sub')
  );

CREATE POLICY "room_member_realtime_insert_presence"
  ON realtime.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    extension IN ('presence')
    AND public.is_room_member(realtime.topic(), auth.jwt() ->> 'sub')
  );
