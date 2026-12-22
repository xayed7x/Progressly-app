-- ============================================================================
-- 008_cron_day_fix.sql
-- Apply AFTER 007_push_notifications.sql (Supabase dashboard -> SQL Editor -> Run).
-- Idempotent; additive + one function replaced.
--
-- BUG FIXED: the evening reminder never fired. cron_push_candidates() decided "which day is
-- this person living" from user_sessions.current_effective_date, but that column is only
-- written when a timer is first started or "End my day" is pressed. A value of YESTERDAY
-- (which passes the old "not stale" check) made the cron look at yesterday's study minutes
-- (>= 50% of target) instead of today's 26 minutes, so nobody was ever reminded.
--
-- NEW RULE (same as the app): the study day starts at user_settings.day_start_hour local time
-- (default 4). A manual "End day" (ended_at < 48 h ago) can only move the day FORWARD, never
-- past the local calendar date.
-- ============================================================================

BEGIN;

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS day_start_hour smallint NOT NULL DEFAULT 4
  CHECK (day_start_hour BETWEEN 0 AND 12);

-- First day of the study/leaderboard week: 0 = Sunday ... 6 = Saturday (default Saturday: Sat-Fri week).
ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS week_start_day smallint NOT NULL DEFAULT 6
  CHECK (week_start_day BETWEEN 0 AND 6);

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
           ((now() AT TIME ZONE COALESCE(us.timezone, 'UTC'))
              - make_interval(hours => COALESCE(us.day_start_hour, 4)))::date AS base_day,
           ses.current_effective_date AS eff,
           ses.ended_at AS ended_at,
           ses.active_timer AS timer
      FROM public.push_subscriptions s
      LEFT JOIN public.user_settings us ON us.user_id = s.user_id::text
      LEFT JOIN public.user_sessions ses ON ses.user_id = s.user_id::text
  ),
  days AS (
    -- The study day: day_start_hour based, moved forward by a recent manual "End day".
    SELECT sb.*,
           GREATEST(
             sb.base_day,
             CASE WHEN sb.eff IS NOT NULL AND sb.ended_at IS NOT NULL
                       AND sb.ended_at > (now() AT TIME ZONE 'UTC') - interval '48 hours'
                       AND sb.eff <= sb.local_date + 1
                  THEN sb.eff END
           ) AS day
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

REVOKE ALL ON FUNCTION public.cron_push_candidates(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cron_push_candidates(text) TO anon, authenticated;

COMMIT;
