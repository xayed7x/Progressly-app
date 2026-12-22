-- ============================================================================
-- 009_weekly_ranking.sql
-- Apply AFTER 008_cron_day_fix.sql (Supabase dashboard -> SQL Editor -> Run).
-- Idempotent. Additive, plus one CHECK constraint widened.
--
-- Weekly ranking: "me + my buddies" by study minutes for one week.
--   * get_weekly_ranking(from, to)  - what the app calls while signed in. Returns TOTALS ONLY
--                                     (name + minutes), for me and the people I am already
--                                     connected to (buddies / study-room mates).
--   * cron_weekly_candidates(secret) - what the cron calls on the last evening of the week.
--
-- Same scope rule as get_buddy_summaries: only the person's own subjects + the legacy
-- "Study" / "Skill Development" categories count.
-- ============================================================================

BEGIN;

-- Weekly-result notification: its own switch, and its own type in the log.
ALTER TABLE public.notification_prefs
  ADD COLUMN IF NOT EXISTS weekly_result boolean NOT NULL DEFAULT true;

ALTER TABLE public.notification_log DROP CONSTRAINT IF EXISTS notification_log_type_check;
ALTER TABLE public.notification_log
  ADD CONSTRAINT notification_log_type_check
  CHECK (type IN ('buddy_live','buddy_joined','evening_reminder','forgotten_timer','weekly_result','morning_plan'));

-- ---------------------------------------------------------------------------
-- Minutes of study-like activity in a date range (inclusive). Internal: not callable by clients.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._study_minutes_between(p_user uuid, p_from date, p_to date)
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
     AND la.effective_date BETWEEN p_from AND p_to
     AND (lower(c.name) IN ('study', 'skill development')
          OR lower(c.name) = ANY (ARRAY(SELECT lower(x) FROM unnest(COALESCE(sp.subjects, '{}'::text[])) x)));
$$;

-- ---------------------------------------------------------------------------
-- Totals for p_me and everyone p_me is connected to. Internal: not callable by clients.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._weekly_totals(p_me uuid, p_from date, p_to date)
RETURNS TABLE (uid uuid, display_name text, minutes integer, is_me boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH people AS (
    SELECT p_me AS pid
    UNION
    SELECT CASE WHEN c.user_a = p_me THEN c.user_b ELSE c.user_a END
      FROM public.buddy_connections c WHERE p_me IN (c.user_a, c.user_b)
    UNION
    SELECT m2.user_id
      FROM public.study_room_members m1
      JOIN public.study_room_members m2 ON m2.room_id = m1.room_id AND m2.user_id <> p_me
     WHERE m1.user_id = p_me
  )
  SELECT p.pid,
         CASE WHEN p.pid = p_me THEN COALESCE(NULLIF(sp.display_name, ''), 'You')
              ELSE COALESCE(NULLIF(sp.display_name, ''), 'Buddy') END,
         public._study_minutes_between(p.pid, p_from, p_to),
         (p.pid = p_me)
    FROM people p
    LEFT JOIN public.study_profiles sp ON sp.user_id = p.pid;
$$;

-- ---------------------------------------------------------------------------
-- What the app calls. The range is capped so it cannot be used to read long histories.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_weekly_ranking(p_from date, p_to date)
RETURNS TABLE (buddy_id uuid, display_name text, minutes integer, is_me boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 13 THEN
    RAISE EXCEPTION 'invalid range' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT t.uid, t.display_name, t.minutes, t.is_me
      FROM public._weekly_totals(auth.uid(), p_from, p_to) t
     ORDER BY t.minutes DESC, t.is_me DESC, t.display_name, t.uid;
END;
$$;

-- ---------------------------------------------------------------------------
-- Cron: one row per DEVICE of every person who (a) has push devices, (b) has at least one buddy and
-- (c) is in the last evening (20:00-22:59 local) of their ranking week right now.
-- The week is the 7 local days ending today. The last day is the one before user_settings.week_start_day.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cron_weekly_candidates(p_secret text)
RETURNS TABLE (
  uid uuid, ep text, p256dh_key text, auth_key text, tz text,
  enabled boolean, buddy_live boolean, buddy_joined boolean, evening_reminder boolean, forgotten_timer boolean,
  weekly_result boolean,
  evening_time text, sent_today integer, last_ref_at timestamptz,
  week_from date, week_minutes integer, week_rank integer, week_people integer,
  ahead_name text, ahead_gap integer, weekly_sent boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public._cron_guard(p_secret);
  RETURN QUERY
  WITH subs AS (
    SELECT s.user_id AS u, s.endpoint, s.p256dh, s.auth,
           COALESCE(us.timezone, 'UTC') AS z,
           (now() AT TIME ZONE COALESCE(us.timezone, 'UTC')) AS local_now,
           COALESCE(us.week_start_day, 6) AS wsd
      FROM public.push_subscriptions s
      LEFT JOIN public.user_settings us ON us.user_id = s.user_id::text
  ),
  due AS (
    SELECT sb.*, sb.local_now::date AS local_date
      FROM subs sb
     WHERE extract(dow FROM sb.local_now)::int = (sb.wsd + 6) % 7
       AND extract(hour FROM sb.local_now)::int BETWEEN 20 AND 22
  ),
  ranked AS (
    SELECT d.*,
           (SELECT t.minutes FROM public._weekly_totals(d.u, d.local_date - 6, d.local_date) t WHERE t.is_me) AS my_min,
           (SELECT count(*)::int FROM public._weekly_totals(d.u, d.local_date - 6, d.local_date) t) AS people,
           (SELECT count(*)::int FROM public._weekly_totals(d.u, d.local_date - 6, d.local_date) t
             WHERE t.minutes > (SELECT t2.minutes FROM public._weekly_totals(d.u, d.local_date - 6, d.local_date) t2 WHERE t2.is_me)) AS ahead_cnt
      FROM due d
  )
  SELECT r.u, r.endpoint, r.p256dh, r.auth, r.z,
         COALESCE(np.enabled, true), COALESCE(np.buddy_live, true), COALESCE(np.buddy_joined, true),
         COALESCE(np.evening_reminder, true), COALESCE(np.forgotten_timer, true),
         COALESCE(np.weekly_result, true),
         to_char(COALESCE(np.evening_time, time '19:00'), 'HH24:MI'),
         (SELECT count(*)::int FROM public.notification_log l
           WHERE l.user_id = r.u
             AND l.sent_at >= (r.local_date::timestamp AT TIME ZONE r.z)),
         NULL::timestamptz,
         (r.local_date - 6),
         r.my_min,
         (r.ahead_cnt + 1),
         r.people,
         -- the person just above me: smallest total that is still higher than mine
         (SELECT t.display_name FROM public._weekly_totals(r.u, r.local_date - 6, r.local_date) t
           WHERE t.minutes > r.my_min ORDER BY t.minutes ASC LIMIT 1),
         (SELECT (min(t.minutes) - r.my_min)::int FROM public._weekly_totals(r.u, r.local_date - 6, r.local_date) t
           WHERE t.minutes > r.my_min),
         EXISTS (SELECT 1 FROM public.notification_log l
                  WHERE l.user_id = r.u AND l.type = 'weekly_result' AND l.ref = (r.local_date - 6)::text)
    FROM ranked r
    LEFT JOIN public.notification_prefs np ON np.user_id = r.u
   WHERE r.people > 1
     AND COALESCE(np.enabled, true);
END;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._study_minutes_between(uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._weekly_totals(uuid, date, date)         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_weekly_ranking(date, date)           FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cron_weekly_candidates(text)             FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_weekly_ranking(date, date)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.cron_weekly_candidates(text)    TO anon, authenticated;  -- guarded by the Vault secret

COMMIT;
