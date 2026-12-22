-- ============================================================================
-- 010_ai.sql
-- Apply AFTER 009_weekly_ranking.sql (Supabase dashboard -> SQL Editor -> Run).
-- Idempotent. One function replaced (coach limit 30 -> 15); everything else is new.
--
--   1. consume_chat_message()  : the coach limit is now 15 messages a day.
--   2. ai_usage                : per-user, per-day counters for "plan" (Plan my day) and "notify" (AI-written
--                                notification texts). Same pattern as chat_usage: users can READ their own
--                                counter, only the functions below can change it.
--   3. consume_plan_request()  : atomic "take one Plan-my-day request" (max 3 a day).
--   4. cron_consume_ai_text()  : atomic "take one AI notification text" for a user (max 3 a day), cron only.
--   5. cron_ai_context()       : the few numbers the model may see about a person (own numbers only).
--   6. Morning plan            : notification_prefs.morning_plan (opt-in, default OFF) + morning_time,
--                                and cron_morning_candidates() that finds who is due.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Coach: 15 messages a day (keep in sync with CHAT_DAILY_LIMIT in src/lib/chat/limits.ts)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_chat_message()
RETURNS TABLE (allowed boolean, used integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit CONSTANT integer := 15;
  v_uid   text := auth.uid()::text;
  v_tz    text;
  v_date  date;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT us.timezone INTO v_tz FROM public.user_settings us WHERE us.user_id = v_uid;
  BEGIN
    v_date := (now() AT TIME ZONE COALESCE(v_tz, 'UTC'))::date;
  EXCEPTION WHEN OTHERS THEN
    v_date := (now() AT TIME ZONE 'UTC')::date;
  END;

  INSERT INTO public.chat_usage AS cu (user_id, usage_date, message_count)
  VALUES (v_uid, v_date, 1)
  ON CONFLICT (user_id, usage_date) DO UPDATE
    SET message_count = cu.message_count + 1, updated_at = now()
    WHERE cu.message_count < v_limit
  RETURNING cu.message_count INTO v_count;

  IF v_count IS NULL THEN
    SELECT cu.message_count INTO v_count
      FROM public.chat_usage cu WHERE cu.user_id = v_uid AND cu.usage_date = v_date;
    RETURN QUERY SELECT false, COALESCE(v_count, v_limit);
  ELSE
    RETURN QUERY SELECT true, v_count;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_chat_message() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_chat_message() TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. ai_usage
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_usage (
  user_id     uuid    NOT NULL,
  usage_date  date    NOT NULL,
  kind        text    NOT NULL CHECK (kind IN ('plan', 'notify')),
  use_count   integer NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, usage_date, kind)
);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage FROM PUBLIC, anon;
GRANT SELECT ON public.ai_usage TO authenticated;

DROP POLICY IF EXISTS ai_usage_select_own ON public.ai_usage;
CREATE POLICY ai_usage_select_own ON public.ai_usage FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. Plan my day: 3 a day, the caller's local date
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_plan_request()
RETURNS TABLE (allowed boolean, used integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit CONSTANT integer := 3;
  v_uid   uuid := auth.uid();
  v_tz    text;
  v_date  date;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT us.timezone INTO v_tz FROM public.user_settings us WHERE us.user_id = v_uid::text;
  BEGIN
    v_date := (now() AT TIME ZONE COALESCE(v_tz, 'UTC'))::date;
  EXCEPTION WHEN OTHERS THEN
    v_date := (now() AT TIME ZONE 'UTC')::date;
  END;

  INSERT INTO public.ai_usage AS au (user_id, usage_date, kind, use_count)
  VALUES (v_uid, v_date, 'plan', 1)
  ON CONFLICT (user_id, usage_date, kind) DO UPDATE
    SET use_count = au.use_count + 1, updated_at = now()
    WHERE au.use_count < v_limit
  RETURNING au.use_count INTO v_count;

  IF v_count IS NULL THEN
    SELECT au.use_count INTO v_count
      FROM public.ai_usage au WHERE au.user_id = v_uid AND au.usage_date = v_date AND au.kind = 'plan';
    RETURN QUERY SELECT false, COALESCE(v_count, v_limit);
  ELSE
    RETURN QUERY SELECT true, v_count;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_plan_request() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_plan_request() TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. AI notification texts: at most 3 per person per (local) day. Cron only (Vault secret).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cron_consume_ai_text(p_secret text, p_user uuid, p_date date)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit CONSTANT integer := 3;
  v_count integer;
BEGIN
  PERFORM public._cron_guard(p_secret);
  INSERT INTO public.ai_usage AS au (user_id, usage_date, kind, use_count)
  VALUES (p_user, p_date, 'notify', 1)
  ON CONFLICT (user_id, usage_date, kind) DO UPDATE
    SET use_count = au.use_count + 1, updated_at = now()
    WHERE au.use_count < v_limit
  RETURNING au.use_count INTO v_count;
  RETURN v_count IS NOT NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. What the model may know about a person: THEIR OWN numbers and subject names, days to the exam.
--    (Buddy totals for the weekly text come from cron_weekly_candidates, which the person can already see in the app.)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cron_ai_context(p_secret text, p_users uuid[])
RETURNS TABLE (
  uid uuid, subjects text[], exam_days integer,
  today_minutes integer, yesterday_minutes integer, target_minutes integer, week_minutes integer
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public._cron_guard(p_secret);
  RETURN QUERY
  WITH u AS (
    SELECT x AS id,
           COALESCE(us.timezone, 'UTC') AS z,
           ((now() AT TIME ZONE COALESCE(us.timezone, 'UTC'))
              - make_interval(hours => COALESCE(us.day_start_hour, 4)))::date AS day,
           COALESCE(us.week_start_day, 6) AS wsd
      FROM unnest(p_users) x
      LEFT JOIN public.user_settings us ON us.user_id = x::text
  )
  SELECT u.id,
         COALESCE(sp.subjects, '{}'::text[]),
         CASE WHEN sp.exam_date IS NULL THEN NULL ELSE (sp.exam_date - u.day)::int END,
         public._push_studied_minutes(u.id, u.day),
         public._push_studied_minutes(u.id, u.day - 1),
         public._push_target_minutes(u.id, u.day),
         public._study_minutes_between(u.id, u.day - ((extract(dow FROM u.day)::int - u.wsd + 7) % 7), u.day)
    FROM u
    LEFT JOIN public.study_profiles sp ON sp.user_id = u.id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Morning plan notification: opt-in (default OFF), at a time the person picks (default 07:30).
--    Quiet hours end at 07:00, so the app never lets this be earlier than 07:00.
-- ---------------------------------------------------------------------------
ALTER TABLE public.notification_prefs
  ADD COLUMN IF NOT EXISTS morning_plan boolean NOT NULL DEFAULT false;
ALTER TABLE public.notification_prefs
  ADD COLUMN IF NOT EXISTS morning_time time NOT NULL DEFAULT '07:30';

CREATE OR REPLACE FUNCTION public.cron_morning_candidates(p_secret text)
RETURNS TABLE (
  uid uuid, ep text, p256dh_key text, auth_key text, tz text,
  enabled boolean, buddy_live boolean, buddy_joined boolean, evening_reminder boolean, forgotten_timer boolean,
  weekly_result boolean, morning_plan boolean,
  evening_time text, morning_time text, sent_today integer, last_ref_at timestamptz,
  local_date date, morning_sent boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public._cron_guard(p_secret);
  RETURN QUERY
  WITH subs AS (
    SELECT s.user_id AS u, s.endpoint, s.p256dh, s.auth,
           COALESCE(us.timezone, 'UTC') AS z,
           (now() AT TIME ZONE COALESCE(us.timezone, 'UTC')) AS local_now
      FROM public.push_subscriptions s
      LEFT JOIN public.user_settings us ON us.user_id = s.user_id::text
  )
  SELECT sb.u, sb.endpoint, sb.p256dh, sb.auth, sb.z,
         np.enabled, np.buddy_live, np.buddy_joined, np.evening_reminder, np.forgotten_timer,
         np.weekly_result, np.morning_plan,
         to_char(np.evening_time, 'HH24:MI'), to_char(np.morning_time, 'HH24:MI'),
         (SELECT count(*)::int FROM public.notification_log l
           WHERE l.user_id = sb.u
             AND l.sent_at >= (sb.local_now::date::timestamp AT TIME ZONE sb.z)),
         NULL::timestamptz,
         sb.local_now::date,
         EXISTS (SELECT 1 FROM public.notification_log l
                  WHERE l.user_id = sb.u AND l.type = 'morning_plan' AND l.ref = sb.local_now::date::text)
    FROM subs sb
    JOIN public.notification_prefs np ON np.user_id = sb.u
   WHERE np.enabled AND np.morning_plan                      -- opt-in only
     AND (sb.local_now::time) >= np.morning_time
     AND (sb.local_now::time) <  np.morning_time + interval '30 minutes';
END;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.cron_consume_ai_text(text, uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cron_ai_context(text, uuid[])          FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cron_morning_candidates(text)          FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cron_consume_ai_text(text, uuid, date) TO anon, authenticated;  -- guarded by the Vault secret
GRANT EXECUTE ON FUNCTION public.cron_ai_context(text, uuid[])          TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_morning_candidates(text)          TO anon, authenticated;

COMMIT;
