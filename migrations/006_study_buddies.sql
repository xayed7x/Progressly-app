-- ============================================================================
-- 006_study_buddies.sql
-- Apply AFTER 005_user_settings_and_chat_usage.sql
-- (Supabase dashboard -> SQL Editor -> paste -> Run). Idempotent; additive only:
-- no existing table is altered and no rows are touched.
--
-- Adds:
--   study_profiles      per-user study setup (subjects, daily target, exam date, privacy flags)
--   study_day_targets   per-day target overrides ("today" / "tomorrow")
--   buddy_invites       6-character invite codes (share link = /invite/<CODE>)
--   buddy_connections   mutual buddy pairs (ONE row per pair, user_a < user_b)
--   study_rooms / study_room_members   small rooms, max 6 people
--   buddy_invite_attempts              failed-code throttle
--
-- PRIVACY MODEL
--   * Every table has RLS. Nobody can read another person's profile, targets,
--     activities, notes, goals, challenges or chat through these tables.
--   * The ONLY way to see another person's progress is get_buddy_summaries(date).
--     It is SECURITY DEFINER, takes NO user id argument, derives the visible set
--     from the caller's own connections/rooms, and returns ONLY:
--       display name, minutes studied on that day, target minutes, "live now"
--       flag + subject name + start time, and the subject NAMES studied that day.
--     Never activity names, notes, identity/why statements, goals or chat.
--   * Buddies are created ONLY by accept_buddy_invite() (no INSERT policy).
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.study_profiles (
  user_id              uuid PRIMARY KEY,
  display_name         text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 40),
  subjects             text[] NOT NULL DEFAULT '{}' CHECK (cardinality(subjects) <= 30),
  daily_target_minutes integer NOT NULL DEFAULT 0 CHECK (daily_target_minutes BETWEEN 0 AND 1440),
  exam_date            date,
  show_live_status     boolean NOT NULL DEFAULT true,
  show_non_study       boolean NOT NULL DEFAULT false,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_day_targets (
  user_id     uuid NOT NULL,
  target_date date NOT NULL,
  minutes     integer NOT NULL CHECK (minutes BETWEEN 0 AND 1440),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, target_date)
);

CREATE TABLE IF NOT EXISTS public.study_rooms (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  owner_id   uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_room_members (
  room_id   uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX IF NOT EXISTS study_room_members_user_idx ON public.study_room_members (user_id);

CREATE TABLE IF NOT EXISTS public.buddy_invites (
  code       text PRIMARY KEY CHECK (code ~ '^[A-Z2-9]{6}$'),
  inviter_id uuid NOT NULL,
  room_id    uuid REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '14 days'
);
CREATE INDEX IF NOT EXISTS buddy_invites_inviter_idx ON public.buddy_invites (inviter_id);

CREATE TABLE IF NOT EXISTS public.buddy_connections (
  user_a     uuid NOT NULL,
  user_b     uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX IF NOT EXISTS buddy_connections_b_idx ON public.buddy_connections (user_b);

CREATE TABLE IF NOT EXISTS public.buddy_invite_attempts (
  user_id uuid NOT NULL,
  at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS buddy_invite_attempts_idx ON public.buddy_invite_attempts (user_id, at);

-- ---------------------------------------------------------------------------
-- 2. Row Level Security
-- ---------------------------------------------------------------------------
ALTER TABLE public.study_profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_day_targets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_rooms           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_members    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_invites         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_connections     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_invite_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.study_profiles, public.study_day_targets, public.study_rooms,
              public.study_room_members, public.buddy_invites, public.buddy_connections,
              public.buddy_invite_attempts FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_profiles    TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_day_targets TO authenticated;
GRANT SELECT                         ON public.study_rooms        TO authenticated;
GRANT SELECT                         ON public.study_room_members TO authenticated;
GRANT SELECT, DELETE                 ON public.buddy_invites      TO authenticated;
GRANT SELECT, DELETE                 ON public.buddy_connections  TO authenticated;
-- buddy_invite_attempts: no grant at all (only the SECURITY DEFINER functions touch it).

-- Own-row policies ----------------------------------------------------------
DROP POLICY IF EXISTS study_profiles_own ON public.study_profiles;
CREATE POLICY study_profiles_own ON public.study_profiles FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS study_day_targets_own ON public.study_day_targets;
CREATE POLICY study_day_targets_own ON public.study_day_targets FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

-- Invites: the inviter sees and can revoke their own codes. Creation is function-only.
DROP POLICY IF EXISTS buddy_invites_select_own ON public.buddy_invites;
DROP POLICY IF EXISTS buddy_invites_delete_own ON public.buddy_invites;
CREATE POLICY buddy_invites_select_own ON public.buddy_invites FOR SELECT TO authenticated
  USING (inviter_id = (select auth.uid()));
CREATE POLICY buddy_invites_delete_own ON public.buddy_invites FOR DELETE TO authenticated
  USING (inviter_id = (select auth.uid()));

-- Connections: you can read / remove only the pairs you are part of.
-- No INSERT/UPDATE policy: a connection can only be created by accept_buddy_invite().
DROP POLICY IF EXISTS buddy_connections_select_own ON public.buddy_connections;
DROP POLICY IF EXISTS buddy_connections_delete_own ON public.buddy_connections;
CREATE POLICY buddy_connections_select_own ON public.buddy_connections FOR SELECT TO authenticated
  USING ((select auth.uid()) IN (user_a, user_b));
CREATE POLICY buddy_connections_delete_own ON public.buddy_connections FOR DELETE TO authenticated
  USING ((select auth.uid()) IN (user_a, user_b));

-- Room membership helper (SECURITY DEFINER so the policies below don't recurse).
CREATE OR REPLACE FUNCTION public.is_room_member(p_room uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_room_members m
    WHERE m.room_id = p_room AND m.user_id = auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.is_room_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_room_member(uuid) TO authenticated;

DROP POLICY IF EXISTS study_rooms_select_member ON public.study_rooms;
CREATE POLICY study_rooms_select_member ON public.study_rooms FOR SELECT TO authenticated
  USING (public.is_room_member(id));

DROP POLICY IF EXISTS study_room_members_select_member ON public.study_room_members;
CREATE POLICY study_room_members_select_member ON public.study_room_members FOR SELECT TO authenticated
  USING (public.is_room_member(room_id));

-- ---------------------------------------------------------------------------
-- 3. Internal helper: tolerant timestamp parse (never raises)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._buddy_safe_ts(p_text text)
RETURNS timestamptz
LANGUAGE plpgsql IMMUTABLE
AS $$
BEGIN
  RETURN p_text::timestamptz;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._buddy_safe_ts(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._buddy_safe_ts(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. create_buddy_invite(room?) -> code
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_buddy_invite(p_room_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_alphabet CONSTANT text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- 31 chars, no I/L/O/0/1
  v_code     text;
  v_hex      text;
  v_try      integer := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;

  IF p_room_id IS NOT NULL AND NOT public.is_room_member(p_room_id) THEN
    RAISE EXCEPTION 'not a member of that room' USING ERRCODE = '42501';
  END IF;

  -- Keep the number of live codes small.
  IF (SELECT count(*) FROM public.buddy_invites
       WHERE inviter_id = v_uid AND expires_at > now()) >= 10 THEN
    DELETE FROM public.buddy_invites
     WHERE code IN (SELECT code FROM public.buddy_invites
                     WHERE inviter_id = v_uid ORDER BY created_at ASC LIMIT 1);
  END IF;

  LOOP
    v_try := v_try + 1;
    -- 6 secure random bytes (from a v4 UUID) -> 6 characters.
    v_hex := replace(gen_random_uuid()::text, '-', '');
    v_code := '';
    FOR i IN 0..5 LOOP
      v_code := v_code || substr(v_alphabet, (get_byte(decode(substr(v_hex, 2 * i + 1, 2), 'hex'), 0) % 31) + 1, 1);
    END LOOP;
    BEGIN
      INSERT INTO public.buddy_invites (code, inviter_id, room_id) VALUES (v_code, v_uid, p_room_id);
      RETURN v_code;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 5 THEN RAISE; END IF;
    END;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. peek_buddy_invite(code) -> who is inviting (signed-in users only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.peek_buddy_invite(p_code text)
RETURNS TABLE (valid boolean, inviter_name text, room_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_inv public.buddy_invites%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;

  SELECT * INTO v_inv FROM public.buddy_invites
   WHERE code = upper(btrim(p_code)) AND expires_at > now();
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::text, NULL::text;
    RETURN;
  END IF;

  RETURN QUERY
    SELECT true,
           COALESCE(NULLIF((SELECT sp.display_name FROM public.study_profiles sp WHERE sp.user_id = v_inv.inviter_id), ''), 'A friend'),
           (SELECT r.name FROM public.study_rooms r WHERE r.id = v_inv.room_id);
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. accept_buddy_invite(code) -> status
--    status: connected | already | room_joined | room_full | buddy_limit |
--            self | invalid | rate_limited
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_buddy_invite(p_code text)
RETURNS TABLE (status text, inviter_name text, room_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_inv  public.buddy_invites%ROWTYPE;
  v_name text;
  v_a    uuid;
  v_b    uuid;
  v_new  integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;

  -- Throttle code guessing: 10 failures per hour.
  DELETE FROM public.buddy_invite_attempts WHERE at < now() - interval '1 day';
  IF (SELECT count(*) FROM public.buddy_invite_attempts
       WHERE user_id = v_uid AND at > now() - interval '1 hour') >= 10 THEN
    RETURN QUERY SELECT 'rate_limited'::text, NULL::text, NULL::uuid;
    RETURN;
  END IF;

  SELECT * INTO v_inv FROM public.buddy_invites
   WHERE code = upper(btrim(p_code)) AND expires_at > now();
  IF NOT FOUND THEN
    INSERT INTO public.buddy_invite_attempts (user_id) VALUES (v_uid);
    RETURN QUERY SELECT 'invalid'::text, NULL::text, NULL::uuid;
    RETURN;
  END IF;

  v_name := COALESCE(NULLIF((SELECT sp.display_name FROM public.study_profiles sp WHERE sp.user_id = v_inv.inviter_id), ''), 'A friend');

  IF v_inv.inviter_id = v_uid THEN
    RETURN QUERY SELECT 'self'::text, v_name, v_inv.room_id;
    RETURN;
  END IF;

  -- Room invite: join the room (max 6), and also become buddies with the inviter.
  IF v_inv.room_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.study_room_members m WHERE m.room_id = v_inv.room_id AND m.user_id = v_uid) THEN
      -- Lock the room row so two joins cannot both take the 6th seat.
      PERFORM 1 FROM public.study_rooms r WHERE r.id = v_inv.room_id FOR UPDATE;
      IF (SELECT count(*) FROM public.study_room_members m WHERE m.room_id = v_inv.room_id) >= 6 THEN
        RETURN QUERY SELECT 'room_full'::text, v_name, v_inv.room_id;
        RETURN;
      END IF;
      INSERT INTO public.study_room_members (room_id, user_id) VALUES (v_inv.room_id, v_uid)
        ON CONFLICT DO NOTHING;
      RETURN QUERY SELECT 'room_joined'::text, v_name, v_inv.room_id;
      RETURN;
    END IF;
    RETURN QUERY SELECT 'already'::text, v_name, v_inv.room_id;
    RETURN;
  END IF;

  -- Plain buddy invite: one mutual row, ordered pair.
  v_a := LEAST(v_uid, v_inv.inviter_id);
  v_b := GREATEST(v_uid, v_inv.inviter_id);

  IF EXISTS (SELECT 1 FROM public.buddy_connections c WHERE c.user_a = v_a AND c.user_b = v_b) THEN
    RETURN QUERY SELECT 'already'::text, v_name, NULL::uuid;
    RETURN;
  END IF;

  IF (SELECT count(*) FROM public.buddy_connections c WHERE v_uid IN (c.user_a, c.user_b)) >= 20
     OR (SELECT count(*) FROM public.buddy_connections c WHERE v_inv.inviter_id IN (c.user_a, c.user_b)) >= 20 THEN
    RETURN QUERY SELECT 'buddy_limit'::text, v_name, NULL::uuid;
    RETURN;
  END IF;

  INSERT INTO public.buddy_connections (user_a, user_b) VALUES (v_a, v_b) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_new = ROW_COUNT;
  RETURN QUERY SELECT (CASE WHEN v_new > 0 THEN 'connected' ELSE 'already' END)::text, v_name, NULL::uuid;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Rooms: create / leave / list
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_study_room(p_name text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id  uuid;
  v_nm  text := btrim(p_name);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;
  IF v_nm IS NULL OR char_length(v_nm) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'invalid room name' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.study_rooms r WHERE r.owner_id = v_uid) >= 3 THEN
    RAISE EXCEPTION 'room limit reached' USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.study_rooms (name, owner_id) VALUES (v_nm, v_uid) RETURNING id INTO v_id;
  INSERT INTO public.study_room_members (room_id, user_id) VALUES (v_id, v_uid);
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_study_room(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;
  DELETE FROM public.study_room_members WHERE room_id = p_room_id AND user_id = v_uid;
  -- Last one out closes the room; if the owner leaves, the longest-standing member takes over.
  IF NOT EXISTS (SELECT 1 FROM public.study_room_members WHERE room_id = p_room_id) THEN
    DELETE FROM public.study_rooms WHERE id = p_room_id;
  ELSE
    UPDATE public.study_rooms r
       SET owner_id = (SELECT m.user_id FROM public.study_room_members m
                        WHERE m.room_id = r.id ORDER BY m.joined_at ASC LIMIT 1)
     WHERE r.id = p_room_id AND r.owner_id = v_uid;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_study_rooms()
RETURNS TABLE (id uuid, name text, member_count integer, is_owner boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;
  RETURN QUERY
    SELECT r.id, r.name,
           (SELECT count(*)::int FROM public.study_room_members m2 WHERE m2.room_id = r.id),
           (r.owner_id = v_uid)
      FROM public.study_rooms r
      JOIN public.study_room_members m ON m.room_id = r.id AND m.user_id = v_uid
     ORDER BY r.created_at;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. get_buddy_summaries(date) - THE ONLY read path to other people's progress
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_buddy_summaries(p_date date)
RETURNS TABLE (
  buddy_id        uuid,
  display_name    text,
  studied_minutes integer,
  target_minutes  integer,
  is_live         boolean,
  live_subject    text,
  live_since      timestamptz,
  subjects_today  text[],
  room_ids        uuid[]
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;

  RETURN QUERY
  WITH visible AS (
    -- people I am connected to ...
    SELECT CASE WHEN c.user_a = v_uid THEN c.user_b ELSE c.user_a END AS uid, NULL::uuid AS room
      FROM public.buddy_connections c
     WHERE v_uid IN (c.user_a, c.user_b)
    UNION ALL
    -- ... and people who share a study room with me
    SELECT m2.user_id, m2.room_id
      FROM public.study_room_members m1
      JOIN public.study_room_members m2 ON m2.room_id = m1.room_id AND m2.user_id <> v_uid
     WHERE m1.user_id = v_uid
  ),
  people AS (
    SELECT v.uid, array_remove(array_agg(DISTINCT v.room), NULL) AS rooms
      FROM visible v GROUP BY v.uid
  ),
  base AS (
    SELECT p.uid, p.rooms, sp.display_name AS dname, sp.show_live_status AS show_live,
           COALESCE(sp.daily_target_minutes, 0) AS default_target,
           ARRAY(SELECT lower(x) FROM unnest(COALESCE(sp.subjects, '{}'::text[])) x) AS subj_lc
      FROM people p
      LEFT JOIN public.study_profiles sp ON sp.user_id = p.uid
  ),
  studied AS (
    -- Only study-like categories count: the person's own subjects + the legacy Study names.
    SELECT b.uid,
           COALESCE(SUM(
             EXTRACT(EPOCH FROM (la.end_time - la.start_time
               + CASE WHEN la.end_time < la.start_time THEN interval '24 hours' ELSE interval '0' END)) / 60
           ), 0)::int AS mins,
           COALESCE(array_agg(DISTINCT c.name::text) FILTER (WHERE c.name IS NOT NULL), '{}'::text[]) AS names
      FROM base b
      LEFT JOIN public.loggedactivity la
             ON la.user_id = b.uid::text AND la.effective_date = p_date
      LEFT JOIN public.category c ON c.id = la.category_id
     WHERE la.id IS NULL
        OR lower(c.name) = ANY (b.subj_lc)
        OR lower(c.name) IN ('study', 'skill development')
     GROUP BY b.uid
  ),
  live AS (
    SELECT b.uid,
           us.active_timer ->> 'category_name' AS subject,
           public._buddy_safe_ts(us.active_timer ->> 'start_time') AS since
      FROM base b
      LEFT JOIN public.user_sessions us ON us.user_id = b.uid::text
  )
  SELECT b.uid,
         COALESCE(NULLIF(b.dname, ''), 'Buddy'),
         COALESCE(s.mins, 0),
         COALESCE(dt.minutes, b.default_target)::int,
         (COALESCE(b.show_live, false)
            AND l.subject IS NOT NULL
            AND l.since IS NOT NULL
            AND l.since > now() - interval '12 hours'
            AND l.since < now() + interval '5 minutes'
            AND (lower(l.subject) = ANY (b.subj_lc) OR lower(l.subject) IN ('study', 'skill development'))),
         CASE WHEN COALESCE(b.show_live, false)
                   AND l.since IS NOT NULL
                   AND l.since > now() - interval '12 hours'
                   AND l.since < now() + interval '5 minutes'
                   AND (lower(l.subject) = ANY (b.subj_lc) OR lower(l.subject) IN ('study', 'skill development'))
              THEN left(l.subject, 40) END,
         CASE WHEN COALESCE(b.show_live, false)
                   AND l.since IS NOT NULL
                   AND l.since > now() - interval '12 hours'
                   AND l.since < now() + interval '5 minutes'
                   AND (lower(l.subject) = ANY (b.subj_lc) OR lower(l.subject) IN ('study', 'skill development'))
              THEN l.since END,
         COALESCE(s.names, '{}'::text[])::text[],
         b.rooms::uuid[]
    FROM base b
    LEFT JOIN studied s ON s.uid = b.uid
    LEFT JOIN live l ON l.uid = b.uid
    LEFT JOIN public.study_day_targets dt ON dt.user_id = b.uid AND dt.target_date = p_date
   ORDER BY b.dname NULLS LAST, b.uid;
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. Function privileges: signed-in users only, never anon / PUBLIC
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.create_buddy_invite(uuid)  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.peek_buddy_invite(text)    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_buddy_invite(text)  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_study_room(text)    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.leave_study_room(uuid)     FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_study_rooms()       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_buddy_summaries(date)  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_buddy_invite(uuid)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.peek_buddy_invite(text)    TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_buddy_invite(text)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_study_room(text)    TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_study_room(uuid)     TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_study_rooms()       TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_buddy_summaries(date)  TO authenticated;

COMMIT;

-- Verification (run separately, after applying):
--   SELECT tablename, rowsecurity FROM pg_tables
--    WHERE schemaname = 'public' AND tablename IN
--      ('study_profiles','study_day_targets','study_rooms','study_room_members',
--       'buddy_invites','buddy_connections','buddy_invite_attempts');   -- all true
