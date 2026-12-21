-- ============================================================================
-- 007_push_notifications.sql
-- Apply AFTER 006_study_buddies.sql (Supabase dashboard -> SQL Editor -> Run).
-- Idempotent; additive only.
--
-- Adds web-push notifications:
--   push_subscriptions  one row per browser/device (endpoint is unique)
--   notification_prefs  per-user switches + evening reminder time (default 19:00)
--   notification_log    what was sent (throttling: max 3/day, 1 per buddy per 3h, dedupe)
--
-- PRIVACY / SECURITY MODEL (same as 006: the app never uses a service-role key)
--   * Every table has RLS: a user manages only their own rows.
--   * Notifying SOMEONE ELSE (a buddy) needs that person's subscription, which RLS hides.
--     That goes through SECURITY DEFINER functions that only ever reach people the caller
--     is already connected to (buddy or study-room mate): push_targets / record_push /
--     drop_push_subscription. Endpoint + keys cannot send anything without the server's
--     VAPID private key.
--   * The time-based sender (/api/cron/notify, every 15 min) runs without a user session.
--     Its functions (cron_*) refuse to run unless the caller passes the secret stored in
--     Supabase Vault ('progressly_cron_secret'), which is the same value as the CRON_SECRET
--     env var in Vercel.
--
-- ONE-TIME MANUAL STEP (do NOT put the secret in this file or in git):
--   SELECT vault.create_secret('<the CRON_SECRET value from Vercel>', 'progressly_cron_secret');
--   (To rotate: SELECT vault.update_secret(id, '<new>') for that secret, and update Vercel.)
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS supabase_vault;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         uuid NOT NULL,
  endpoint        text NOT NULL UNIQUE CHECK (endpoint LIKE 'https://%' AND length(endpoint) <= 2048),
  p256dh          text NOT NULL CHECK (length(p256dh) <= 256),
  auth            text NOT NULL CHECK (length(auth) <= 128),
  user_agent      text CHECK (length(user_agent) <= 512),
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_success_at timestamptz
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON public.push_subscriptions (user_id);

CREATE TABLE IF NOT EXISTS public.notification_prefs (
  user_id          uuid PRIMARY KEY,
  enabled          boolean NOT NULL DEFAULT true,   -- master switch
  buddy_live       boolean NOT NULL DEFAULT true,   -- a buddy started studying
  buddy_joined     boolean NOT NULL DEFAULT true,   -- someone accepted my invite
  evening_reminder boolean NOT NULL DEFAULT true,
  forgotten_timer  boolean NOT NULL DEFAULT true,
  evening_time     time NOT NULL DEFAULT '19:00',   -- in the user's own timezone
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_log (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  type    text NOT NULL CHECK (type IN ('buddy_live','buddy_joined','evening_reminder','forgotten_timer')),
  ref     text NOT NULL DEFAULT '',   -- buddy id / local date / timer start: what makes it a duplicate
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notification_log_user_time_idx ON public.notification_log (user_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS notification_log_ref_idx ON public.notification_log (user_id, type, ref, sent_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Row Level Security: own rows only
-- ---------------------------------------------------------------------------
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_log   ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.push_subscriptions, public.notification_prefs, public.notification_log FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_prefs TO authenticated;
GRANT SELECT                         ON public.notification_log   TO authenticated;  -- rows are written by the functions below

DROP POLICY IF EXISTS push_subscriptions_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_own ON public.push_subscriptions FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS notification_prefs_own ON public.notification_prefs;
CREATE POLICY notification_prefs_own ON public.notification_prefs FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS notification_log_select_own ON public.notification_log;
CREATE POLICY notification_log_select_own ON public.notification_log FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. Helpers (not callable by app users)
-- ---------------------------------------------------------------------------

-- Is p_target someone the caller is connected to (buddy, or shares a study room)?
CREATE OR REPLACE FUNCTION public._push_can_reach(p_target uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p_target IS NOT NULL AND auth.uid() IS NOT NULL AND (
    p_target = auth.uid()
    OR EXISTS (SELECT 1 FROM public.buddy_connections c
                WHERE (c.user_a = auth.uid() AND c.user_b = p_target)
                   OR (c.user_b = auth.uid() AND c.user_a = p_target))
    OR EXISTS (SELECT 1 FROM public.study_room_members m1
                JOIN public.study_room_members m2 ON m2.room_id = m1.room_id
               WHERE m1.user_id = auth.uid() AND m2.user_id = p_target)
  );
$$;

-- Throws unless the caller knows the Vault secret (time-based sender only).
CREATE OR REPLACE FUNCTION public._cron_guard(p_secret text)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_expected text;
BEGIN
  SELECT decrypted_secret INTO v_expected
    FROM vault.decrypted_secrets WHERE name = 'progressly_cron_secret' LIMIT 1;
  IF p_secret IS NULL OR v_expected IS NULL OR p_secret <> v_expected THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '28000';
  END IF;
END;
$$;

-- Minutes of study-like activity on a day (own subjects + legacy Study names), same rule as get_buddy_summaries.
CREATE OR REPLACE FUNCTION public._push_studied_minutes(p_user uuid, p_date date)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(SUM(
           EXTRACT(EPOCH FROM (la.end_time - la.start_time
             + CASE WHEN la.end_time < la.start_time THEN interval '24 hours' ELSE interval '0' END)) / 60
         ), 0)::int
    FROM public.loggedactivity la
    JOIN public.category c ON c.id = la.category_id
    LEFT JOIN public.study_profiles sp ON sp.user_id = p_user
   WHERE la.user_id = p_user::text
     AND la.effective_date = p_date
     AND (lower(c.name) IN ('study', 'skill development')
          OR lower(c.name) = ANY (ARRAY(SELECT lower(x) FROM unnest(COALESCE(sp.subjects, '{}'::text[])) x)));
$$;

CREATE OR REPLACE FUNCTION public._push_target_minutes(p_user uuid, p_date date)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT dt.minutes FROM public.study_day_targets dt WHERE dt.user_id = p_user AND dt.target_date = p_date),
    (SELECT sp.daily_target_minutes FROM public.study_profiles sp WHERE sp.user_id = p_user),
    0)::int;
$$;

-- ---------------------------------------------------------------------------
-- 4. Functions used while a user is signed in (event notifications)
-- ---------------------------------------------------------------------------

-- Register / move a device to the caller (a shared phone can change accounts).
CREATE OR REPLACE FUNCTION public.claim_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 512))
  ON CONFLICT (endpoint) DO UPDATE
     SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
         user_agent = EXCLUDED.user_agent;
END;
$$;

-- Devices + prefs + throttle state of the people the caller may notify.
--   p_only = NULL  -> every buddy / room mate;   p_only = <uuid> -> just that person (must be reachable).
--   p_type/p_ref   -> last_ref_at = when this person last got this (type, ref) (buddy cooldown).
CREATE OR REPLACE FUNCTION public.push_targets(p_only uuid DEFAULT NULL, p_type text DEFAULT NULL, p_ref text DEFAULT NULL)
RETURNS TABLE (
  uid uuid, ep text, p256dh_key text, auth_key text, tz text,
  enabled boolean, buddy_live boolean, buddy_joined boolean, evening_reminder boolean, forgotten_timer boolean,
  evening_time text, sent_today integer, last_ref_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;
  RETURN QUERY
  WITH people AS (
    SELECT CASE WHEN c.user_a = auth.uid() THEN c.user_b ELSE c.user_a END AS pid
      FROM public.buddy_connections c WHERE auth.uid() IN (c.user_a, c.user_b)
    UNION
    SELECT m2.user_id
      FROM public.study_room_members m1
      JOIN public.study_room_members m2 ON m2.room_id = m1.room_id AND m2.user_id <> auth.uid()
     WHERE m1.user_id = auth.uid()
  ),
  chosen AS (SELECT pid FROM people WHERE p_only IS NULL OR pid = p_only)
  SELECT s.user_id, s.endpoint, s.p256dh, s.auth,
         COALESCE(us.timezone, 'UTC'),
         COALESCE(np.enabled, true), COALESCE(np.buddy_live, true), COALESCE(np.buddy_joined, true),
         COALESCE(np.evening_reminder, true), COALESCE(np.forgotten_timer, true),
         to_char(COALESCE(np.evening_time, time '19:00'), 'HH24:MI'),
         (SELECT count(*)::int FROM public.notification_log l
           WHERE l.user_id = s.user_id
             AND l.sent_at >= ((now() AT TIME ZONE COALESCE(us.timezone, 'UTC'))::date)::timestamp
                              AT TIME ZONE COALESCE(us.timezone, 'UTC')),
         (SELECT max(l.sent_at) FROM public.notification_log l
           WHERE l.user_id = s.user_id AND l.type = p_type AND l.ref = p_ref)
    FROM chosen ch
    JOIN public.push_subscriptions s ON s.user_id = ch.pid
    LEFT JOIN public.notification_prefs np ON np.user_id = s.user_id
    LEFT JOIN public.user_settings us ON us.user_id = s.user_id::text;
END;
$$;

-- Write the throttle log after a successful send (and stamp the devices that worked).
CREATE OR REPLACE FUNCTION public.record_push(p_user uuid, p_type text, p_ref text, p_endpoints text[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public._push_can_reach(p_user) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.notification_log (user_id, type, ref) VALUES (p_user, p_type, COALESCE(p_ref, ''));
  UPDATE public.push_subscriptions SET last_success_at = now()
   WHERE user_id = p_user AND endpoint = ANY (COALESCE(p_endpoints, '{}'::text[]));
END;
$$;

-- The push service said 404/410: the subscription is dead.
CREATE OR REPLACE FUNCTION public.drop_push_subscription(p_endpoint text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  DELETE FROM public.push_subscriptions s
   WHERE s.endpoint = p_endpoint AND public._push_can_reach(s.user_id);
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Functions used by the 15-minute sender (no user session; Vault secret required)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cron_push_candidates(p_secret text)
RETURNS TABLE (
  uid uuid, ep text, p256dh_key text, auth_key text, tz text,
  enabled boolean, buddy_live boolean, buddy_joined boolean, evening_reminder boolean, forgotten_timer boolean,
  evening_time text, sent_today integer, last_ref_at timestamptz,
  studied integer, target integer, timer_subject text, timer_start timestamptz,
  evening_sent boolean, forgotten_sent boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public._cron_guard(p_secret);
  RETURN QUERY
  WITH subs AS (
    SELECT s.user_id AS u, s.endpoint, s.p256dh, s.auth,
           COALESCE(us.timezone, 'UTC') AS z,
           (now() AT TIME ZONE COALESCE(us.timezone, 'UTC'))::date AS local_date,
           ses.current_effective_date AS eff,
           ses.active_timer AS timer
      FROM public.push_subscriptions s
      LEFT JOIN public.user_settings us ON us.user_id = s.user_id::text
      LEFT JOIN public.user_sessions ses ON ses.user_id = s.user_id::text
  ),
  days AS (
    -- The day the person is living: their current effective date, unless it is stale.
    SELECT sb.*, CASE WHEN sb.eff IS NOT NULL AND sb.eff >= sb.local_date - 1 THEN sb.eff ELSE sb.local_date END AS day
      FROM subs sb
  )
  SELECT d.u, d.endpoint, d.p256dh, d.auth, d.z,
         COALESCE(np.enabled, true), COALESCE(np.buddy_live, true), COALESCE(np.buddy_joined, true),
         COALESCE(np.evening_reminder, true), COALESCE(np.forgotten_timer, true),
         to_char(COALESCE(np.evening_time, time '19:00'), 'HH24:MI'),
         (SELECT count(*)::int FROM public.notification_log l
           WHERE l.user_id = d.u
             AND l.sent_at >= (d.local_date::timestamp AT TIME ZONE d.z)),
         NULL::timestamptz,
         public._push_studied_minutes(d.u, d.day),
         public._push_target_minutes(d.u, d.day),
         (d.timer ->> 'category_name')::text,
         public._buddy_safe_ts(d.timer ->> 'start_time'),
         EXISTS (SELECT 1 FROM public.notification_log l
                  WHERE l.user_id = d.u AND l.type = 'evening_reminder' AND l.ref = d.local_date::text),
         EXISTS (SELECT 1 FROM public.notification_log l
                  WHERE l.user_id = d.u AND l.type = 'forgotten_timer'
                    AND l.ref = floor(extract(epoch FROM public._buddy_safe_ts(d.timer ->> 'start_time')))::bigint::text)
    FROM days d
    LEFT JOIN public.notification_prefs np ON np.user_id = d.u
   WHERE COALESCE(np.enabled, true);
END;
$$;

CREATE OR REPLACE FUNCTION public.cron_record_push(p_secret text, p_user uuid, p_type text, p_ref text, p_endpoints text[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public._cron_guard(p_secret);
  INSERT INTO public.notification_log (user_id, type, ref) VALUES (p_user, p_type, COALESCE(p_ref, ''));
  UPDATE public.push_subscriptions SET last_success_at = now()
   WHERE user_id = p_user AND endpoint = ANY (COALESCE(p_endpoints, '{}'::text[]));
END;
$$;

CREATE OR REPLACE FUNCTION public.cron_drop_subscription(p_secret text, p_endpoint text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public._cron_guard(p_secret);
  DELETE FROM public.push_subscriptions WHERE endpoint = p_endpoint;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Function privileges
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._push_can_reach(uuid)                         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._cron_guard(text)                             FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._push_studied_minutes(uuid, date)             FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._push_target_minutes(uuid, date)              FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.claim_push_subscription(text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.push_targets(uuid, text, text)                FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_push(uuid, text, text, text[])         FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.drop_push_subscription(text)                  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_push_subscription(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.push_targets(uuid, text, text)             TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_push(uuid, text, text, text[])      TO authenticated;
GRANT EXECUTE ON FUNCTION public.drop_push_subscription(text)               TO authenticated;

-- The sender has no user session, so it calls these as anon; the Vault secret is the gate.
REVOKE ALL ON FUNCTION public.cron_push_candidates(text)                    FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cron_record_push(text, uuid, text, text, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cron_drop_subscription(text, text)            FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cron_push_candidates(text)                 TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_record_push(text, uuid, text, text, text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_drop_subscription(text, text)         TO anon, authenticated;

COMMIT;

-- ---------------------------------------------------------------------------
-- 7. Schedule: every 15 minutes, call the app. Run AFTER creating the Vault secret (see top).
--    Change the URL if the app lives on a different domain.
-- ---------------------------------------------------------------------------
SELECT cron.schedule(
  'progressly-notify',
  '*/15 * * * *',
  $job$
  SELECT net.http_post(
    url     := 'https://progressly-app.vercel.app/api/cron/notify',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets
                                    WHERE name = 'progressly_cron_secret' LIMIT 1)),
    body    := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $job$
);

-- Verification (run separately):
--   SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'progressly-notify';
--   SELECT status_code, created FROM net._http_response ORDER BY created DESC LIMIT 5;
--   SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='public'
--     AND tablename IN ('push_subscriptions','notification_prefs','notification_log');
-- To stop:  SELECT cron.unschedule('progressly-notify');
