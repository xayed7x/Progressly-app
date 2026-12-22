-- ============================================================================
-- 011_privacy_analytics.sql
-- Apply AFTER 010_ai.sql (Supabase dashboard -> SQL Editor -> Run).
-- Idempotent. Additive only.
--
--   1. delete_my_account()  : "Delete my account" in Settings. Removes EVERYTHING of the caller,
--                             including the login (auth.users). No service-role key is used by the app.
--   2. app_events           : first-party product analytics (no third party, no cookies).
--      record_event()       : the only way to write an event (SECURITY DEFINER, validated).
--   3. analytics_* views    : DAU, retention D1/D7/D30, sessions per active user, invites per inviter.
--                             Operator-only: not readable by anon / signed-in users. Run them in the SQL editor.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Events
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL,
  name       text NOT NULL CHECK (name IN (
               'app_open', 'setup_completed', 'session_started', 'session_completed',
               'invite_created', 'invite_accepted', 'push_enabled', 'plan_created', 'notification_opened')),
  props      jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(props) = 'object' AND pg_column_size(props) <= 512),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_events_name_time_idx ON public.app_events (name, created_at);
CREATE INDEX IF NOT EXISTS app_events_user_time_idx ON public.app_events (user_id, created_at);

ALTER TABLE public.app_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.app_events TO authenticated;          -- a person can read (and export) their own events
DROP POLICY IF EXISTS app_events_select_own ON public.app_events;
CREATE POLICY app_events_select_own ON public.app_events FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- Write path. Only known names; props are small and only a few keys are kept; a daily cap stops abuse.
-- invite_accepted: the app sends the invite code; we store the INVITER's id instead (and only when the
-- caller really is connected to that inviter), so "invites accepted per inviter" can be computed.
CREATE OR REPLACE FUNCTION public.record_event(p_name text, p_props jsonb DEFAULT '{}'::jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_props   jsonb := '{}'::jsonb;
  v_inviter uuid;
  v_minutes numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;
  IF p_name NOT IN ('app_open', 'setup_completed', 'session_started', 'session_completed',
                    'invite_created', 'invite_accepted', 'push_enabled', 'plan_created', 'notification_opened') THEN
    RETURN;   -- unknown names are ignored, never an error the app has to handle
  END IF;
  IF (SELECT count(*) FROM public.app_events e WHERE e.user_id = v_uid AND e.created_at > now() - interval '1 day') >= 500 THEN
    RETURN;
  END IF;

  IF jsonb_typeof(COALESCE(p_props, '{}'::jsonb)) = 'object' THEN
    IF p_name = 'session_completed' THEN
      v_minutes := CASE WHEN (p_props ->> 'minutes') ~ '^[0-9]{1,4}$' THEN (p_props ->> 'minutes')::numeric END;
      IF v_minutes IS NOT NULL THEN v_props := jsonb_build_object('minutes', v_minutes); END IF;
    ELSIF p_name = 'notification_opened' AND (p_props ->> 'type') ~ '^[a-z_]{1,24}$' THEN
      v_props := jsonb_build_object('type', p_props ->> 'type');
    ELSIF p_name = 'plan_created' AND (p_props ->> 'source') IN ('ai', 'basic') THEN
      v_props := jsonb_build_object('source', p_props ->> 'source');
    ELSIF p_name = 'invite_accepted' THEN
      SELECT i.inviter_id INTO v_inviter FROM public.buddy_invites i WHERE i.code = upper(btrim(p_props ->> 'code'));
      IF v_inviter IS NULL OR NOT (
           EXISTS (SELECT 1 FROM public.buddy_connections c
                    WHERE c.user_a = LEAST(v_uid, v_inviter) AND c.user_b = GREATEST(v_uid, v_inviter))
        OR EXISTS (SELECT 1 FROM public.study_room_members m1
                     JOIN public.study_room_members m2 ON m2.room_id = m1.room_id
                    WHERE m1.user_id = v_uid AND m2.user_id = v_inviter)) THEN
        RETURN;
      END IF;
      v_props := jsonb_build_object('inviter', v_inviter);
    END IF;
  END IF;

  INSERT INTO public.app_events (user_id, name, props) VALUES (v_uid, p_name, v_props);
END;
$$;

REVOKE ALL ON FUNCTION public.record_event(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_event(text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. delete_my_account()
-- ---------------------------------------------------------------------------
-- Deletes the caller's rows from every table that exists, then the login itself. A person can only
-- ever delete themselves: the id comes from auth.uid(), never from an argument. Rooms they OWN are
-- deleted (members and invites go with them); membership in other people's rooms is just removed.
CREATE OR REPLACE FUNCTION public._delete_rows(p_table text, p_column text, p_uid uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF to_regclass(format('public.%I', p_table)) IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = p_table AND column_name = p_column) THEN
    RETURN;
  END IF;
  EXECUTE format('DELETE FROM public.%I WHERE %I::text = $1', p_table, p_column) USING p_uid::text;
END;
$$;
REVOKE ALL ON FUNCTION public._delete_rows(text, text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id  text := auth.uid()::text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;

  -- sprint data (children first)
  IF to_regclass('public.challenges') IS NOT NULL THEN
    IF to_regclass('public.behavior_patterns') IS NOT NULL THEN
      DELETE FROM public.behavior_patterns WHERE challenge_id IN (SELECT id FROM public.challenges WHERE user_id::text = v_id);
    END IF;
    IF to_regclass('public.daily_challenge_metrics') IS NOT NULL THEN
      DELETE FROM public.daily_challenge_metrics WHERE challenge_id IN (SELECT id FROM public.challenges WHERE user_id::text = v_id);
    END IF;
  END IF;
  PERFORM public._delete_rows('loggedactivity', 'user_id', v_uid);
  PERFORM public._delete_rows('activity_presets', 'user_id', v_uid);
  PERFORM public._delete_rows('dailytarget', 'user_id', v_uid);
  PERFORM public._delete_rows('goal', 'user_id', v_uid);
  PERFORM public._delete_rows('category', 'user_id', v_uid);
  PERFORM public._delete_rows('challenges', 'user_id', v_uid);
  PERFORM public._delete_rows('user_sessions', 'user_id', v_uid);
  PERFORM public._delete_rows('user_settings', 'user_id', v_uid);

  -- coach
  PERFORM public._delete_rows('messages', 'user_id', v_uid);
  PERFORM public._delete_rows('conversations', 'user_id', v_uid);
  PERFORM public._delete_rows('chat_usage', 'user_id', v_uid);
  PERFORM public._delete_rows('ai_usage', 'user_id', v_uid);

  -- notifications
  PERFORM public._delete_rows('notification_log', 'user_id', v_uid);
  PERFORM public._delete_rows('notification_prefs', 'user_id', v_uid);
  PERFORM public._delete_rows('push_subscriptions', 'user_id', v_uid);

  -- study profile, buddies, rooms
  PERFORM public._delete_rows('study_day_targets', 'user_id', v_uid);
  PERFORM public._delete_rows('study_profiles', 'user_id', v_uid);
  PERFORM public._delete_rows('study_room_members', 'user_id', v_uid);
  PERFORM public._delete_rows('study_rooms', 'owner_id', v_uid);       -- cascades members + invites of those rooms
  PERFORM public._delete_rows('buddy_invites', 'inviter_id', v_uid);
  PERFORM public._delete_rows('buddy_invite_attempts', 'user_id', v_uid);
  PERFORM public._delete_rows('buddy_connections', 'user_a', v_uid);
  PERFORM public._delete_rows('buddy_connections', 'user_b', v_uid);

  -- analytics about this person
  PERFORM public._delete_rows('app_events', 'user_id', v_uid);
  IF to_regclass('public.app_events') IS NOT NULL THEN
    DELETE FROM public.app_events WHERE props ->> 'inviter' = v_id;      -- events that point at this person
  END IF;

  -- profile row and the login
  PERFORM public._delete_rows('users', 'id', v_uid);
  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Operator views (UTC days). Not granted to anon / authenticated.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.analytics_dau AS
  SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(DISTINCT user_id) AS dau
    FROM public.app_events
   WHERE name = 'app_open'
   GROUP BY 1
   ORDER BY 1 DESC;

-- Cohort = the day a person first opened the app. dN = share of that cohort that opened the app exactly N days later.
-- NULL until that day has passed for the cohort.
CREATE OR REPLACE VIEW public.analytics_retention AS
  WITH opens AS (
    SELECT DISTINCT user_id, (created_at AT TIME ZONE 'UTC')::date AS day FROM public.app_events WHERE name = 'app_open'
  ),
  cohort AS (SELECT user_id, min(day) AS first_day FROM opens GROUP BY user_id)
  SELECT c.first_day AS cohort_day,
         count(*) AS users,
         CASE WHEN c.first_day + 1  <= (now() AT TIME ZONE 'UTC')::date
              THEN round(100.0 * count(*) FILTER (WHERE EXISTS (SELECT 1 FROM opens o WHERE o.user_id = c.user_id AND o.day = c.first_day + 1))  / count(*), 1) END AS d1_pct,
         CASE WHEN c.first_day + 7  <= (now() AT TIME ZONE 'UTC')::date
              THEN round(100.0 * count(*) FILTER (WHERE EXISTS (SELECT 1 FROM opens o WHERE o.user_id = c.user_id AND o.day = c.first_day + 7))  / count(*), 1) END AS d7_pct,
         CASE WHEN c.first_day + 30 <= (now() AT TIME ZONE 'UTC')::date
              THEN round(100.0 * count(*) FILTER (WHERE EXISTS (SELECT 1 FROM opens o WHERE o.user_id = c.user_id AND o.day = c.first_day + 30)) / count(*), 1) END AS d30_pct
    FROM cohort c
   GROUP BY c.first_day
   ORDER BY c.first_day DESC;

CREATE OR REPLACE VIEW public.analytics_sessions_per_active_user AS
  WITH active AS (
    SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(DISTINCT user_id) AS active_users
      FROM public.app_events WHERE name = 'app_open' GROUP BY 1
  ),
  sessions AS (
    SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS sessions,
           COALESCE(sum((props ->> 'minutes')::numeric), 0) AS minutes
      FROM public.app_events WHERE name = 'session_completed' GROUP BY 1
  )
  SELECT a.day, a.active_users, COALESCE(s.sessions, 0) AS sessions, COALESCE(s.minutes, 0) AS minutes,
         round(COALESCE(s.sessions, 0)::numeric / NULLIF(a.active_users, 0), 2) AS sessions_per_active_user
    FROM active a LEFT JOIN sessions s ON s.day = a.day
   ORDER BY a.day DESC;

CREATE OR REPLACE VIEW public.analytics_invites_per_inviter AS
  WITH created AS (
    SELECT user_id AS inviter, count(*) AS invites_created FROM public.app_events WHERE name = 'invite_created' GROUP BY 1
  ),
  accepted AS (
    SELECT (props ->> 'inviter')::uuid AS inviter, count(*) AS invites_accepted
      FROM public.app_events WHERE name = 'invite_accepted' AND props ? 'inviter' GROUP BY 1
  )
  SELECT COALESCE(c.inviter, a.inviter) AS inviter,
         COALESCE(c.invites_created, 0) AS invites_created,
         COALESCE(a.invites_accepted, 0) AS invites_accepted
    FROM created c FULL JOIN accepted a ON a.inviter = c.inviter
   ORDER BY invites_accepted DESC, invites_created DESC;

REVOKE ALL ON public.analytics_dau, public.analytics_retention,
              public.analytics_sessions_per_active_user, public.analytics_invites_per_inviter
  FROM PUBLIC, anon, authenticated;

COMMIT;
