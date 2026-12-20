-- ============================================================================
-- 005_user_settings_and_chat_usage.sql
-- Apply AFTER 004_enable_rls.sql.
--
--  1. user_settings : each user's IANA timezone (e.g. 'Asia/Dhaka').
--  2. chat_usage    : per-user, per-day AI-coach message counter (limit 30/day).
--  3. consume_chat_message() : atomic "take one message from today's quota".
--
-- Additive only: no existing table is altered, no rows are touched.
-- Idempotent: safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. user_settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id    character varying PRIMARY KEY,
  timezone   text NOT NULL DEFAULT 'UTC',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_settings TO authenticated;

DROP POLICY IF EXISTS user_settings_select_own ON public.user_settings;
DROP POLICY IF EXISTS user_settings_insert_own ON public.user_settings;
DROP POLICY IF EXISTS user_settings_update_own ON public.user_settings;
DROP POLICY IF EXISTS user_settings_delete_own ON public.user_settings;
CREATE POLICY user_settings_select_own ON public.user_settings FOR SELECT TO authenticated
  USING (user_id = (select auth.uid())::text);
CREATE POLICY user_settings_insert_own ON public.user_settings FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid())::text);
CREATE POLICY user_settings_update_own ON public.user_settings FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())::text) WITH CHECK (user_id = (select auth.uid())::text);
CREATE POLICY user_settings_delete_own ON public.user_settings FOR DELETE TO authenticated
  USING (user_id = (select auth.uid())::text);

-- ----------------------------------------------------------------------------
-- 2. chat_usage
--    Users can READ their own counter but can NOT write it directly (no
--    insert/update/delete policy). Only consume_chat_message() below changes it,
--    so a user cannot reset their own quota through the REST API.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_usage (
  user_id       character varying NOT NULL,
  usage_date    date NOT NULL,
  message_count integer NOT NULL DEFAULT 0 CHECK (message_count >= 0),
  updated_at    timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, usage_date)
);

ALTER TABLE public.chat_usage ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.chat_usage TO authenticated;

DROP POLICY IF EXISTS chat_usage_select_own ON public.chat_usage;
CREATE POLICY chat_usage_select_own ON public.chat_usage FOR SELECT TO authenticated
  USING (user_id = (select auth.uid())::text);

-- ----------------------------------------------------------------------------
-- 3. consume_chat_message()
--    * SECURITY DEFINER so it can write chat_usage despite RLS; identity comes
--      from auth.uid() (the caller's JWT), never from an argument.
--    * The daily limit is a constant HERE (keep in sync with CHAT_DAILY_LIMIT in
--      src/lib/chat/limits.ts). It is not a parameter, so a caller cannot raise it.
--    * "Today" is the caller's local date, from user_settings.timezone (UTC if
--      unset/invalid).
--    * One atomic upsert: concurrent requests can never exceed the limit.
--    Returns (allowed, used): used = messages counted today after this call.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_chat_message()
RETURNS TABLE (allowed boolean, used integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit CONSTANT integer := 30;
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
    -- Conflict + WHERE false: the quota is exhausted.
    SELECT cu.message_count INTO v_count
      FROM public.chat_usage cu WHERE cu.user_id = v_uid AND cu.usage_date = v_date;
    RETURN QUERY SELECT false, COALESCE(v_count, v_limit);
  ELSE
    RETURN QUERY SELECT true, v_count;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_chat_message() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consume_chat_message() FROM anon;
GRANT EXECUTE ON FUNCTION public.consume_chat_message() TO authenticated;

COMMIT;

-- Verification (run separately):
--   SELECT * FROM public.consume_chat_message();     -- as a signed-in user via the app, not in the SQL editor
--   SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename IN ('user_settings','chat_usage');
