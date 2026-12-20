-- ============================================================================
-- 004_enable_rls.sql
-- Enable Row Level Security on EVERY table in the public schema and add
-- per-user policies. After this migration the Next.js app talks to Postgres
-- through PostgREST with the signed-in user's JWT, so RLS is what isolates users.
--
-- HOW TO APPLY: Supabase dashboard -> SQL Editor -> paste -> Run.
-- Idempotent: safe to run more than once. Does not delete or modify any rows.
--
-- ID TYPES (important):
--   * varchar user_id : category, dailytarget, goal, loggedactivity, challenges,
--                       user_sessions, activity_presets, users(id)
--                       -> compared with auth.uid()::text
--   * uuid user_id    : conversations, messages -> compared with auth.uid()
--
-- NO policy is created for the `anon` role: signed-out requests see nothing.
-- The `postgres` role / service role bypass RLS, so the old FastAPI backend
-- (direct DATABASE_URL connection as `postgres`) keeps working until you
-- switch it off. If your DATABASE_URL uses a custom role without BYPASSRLS,
-- Render will start getting empty results after this migration - see the
-- migration report before applying.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Enable RLS on every ordinary table in public (including ones this repo
--    does not know about). Tables without a policy below become deny-all for
--    anon/authenticated, which is the safe default.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Privileges for the `authenticated` role (RLS still decides which rows).
--    Idempotent; Supabase usually grants these by default.
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.goal, public.category, public.dailytarget, public.loggedactivity,
  public.challenges, public.daily_challenge_metrics, public.behavior_patterns,
  public.user_sessions, public.activity_presets, public.users,
  public.conversations, public.messages
TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Simple "row belongs to me" tables with a varchar user_id column.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'goal', 'category', 'dailytarget', 'challenges',
    'user_sessions', 'activity_presets'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_update_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete_own', tbl);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (user_id = (select auth.uid())::text)',
      tbl || '_select_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid())::text)',
      tbl || '_insert_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (user_id = (select auth.uid())::text) WITH CHECK (user_id = (select auth.uid())::text)',
      tbl || '_update_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (user_id = (select auth.uid())::text)',
      tbl || '_delete_own', tbl);
  END LOOP;
END $$;

-- activity_presets.category_id must also point at one of MY categories.
DROP POLICY IF EXISTS activity_presets_insert_own ON public.activity_presets;
CREATE POLICY activity_presets_insert_own ON public.activity_presets
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())::text
    AND (category_id IS NULL OR EXISTS (
      SELECT 1 FROM public.category c
      WHERE c.id = activity_presets.category_id AND c.user_id = (select auth.uid())::text))
  );
DROP POLICY IF EXISTS activity_presets_update_own ON public.activity_presets;
CREATE POLICY activity_presets_update_own ON public.activity_presets
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())::text)
  WITH CHECK (
    user_id = (select auth.uid())::text
    AND (category_id IS NULL OR EXISTS (
      SELECT 1 FROM public.category c
      WHERE c.id = activity_presets.category_id AND c.user_id = (select auth.uid())::text))
  );

-- ----------------------------------------------------------------------------
-- 4. users: the row id IS the auth user id (varchar).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS users_select_own ON public.users;
DROP POLICY IF EXISTS users_insert_own ON public.users;
DROP POLICY IF EXISTS users_update_own ON public.users;
DROP POLICY IF EXISTS users_delete_own ON public.users;
CREATE POLICY users_select_own ON public.users FOR SELECT TO authenticated
  USING (id = (select auth.uid())::text);
CREATE POLICY users_insert_own ON public.users FOR INSERT TO authenticated
  WITH CHECK (id = (select auth.uid())::text);
CREATE POLICY users_update_own ON public.users FOR UPDATE TO authenticated
  USING (id = (select auth.uid())::text) WITH CHECK (id = (select auth.uid())::text);
CREATE POLICY users_delete_own ON public.users FOR DELETE TO authenticated
  USING (id = (select auth.uid())::text);

-- ----------------------------------------------------------------------------
-- 5. loggedactivity: mine, AND category_id / challenge_id must be mine too
--    (database-level backstop for the "reject a category that is not yours" rule).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS loggedactivity_select_own ON public.loggedactivity;
DROP POLICY IF EXISTS loggedactivity_insert_own ON public.loggedactivity;
DROP POLICY IF EXISTS loggedactivity_update_own ON public.loggedactivity;
DROP POLICY IF EXISTS loggedactivity_delete_own ON public.loggedactivity;

CREATE POLICY loggedactivity_select_own ON public.loggedactivity FOR SELECT TO authenticated
  USING (user_id = (select auth.uid())::text);

CREATE POLICY loggedactivity_insert_own ON public.loggedactivity FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())::text
    AND (category_id IS NULL OR EXISTS (
      SELECT 1 FROM public.category c
      WHERE c.id = loggedactivity.category_id AND c.user_id = (select auth.uid())::text))
    AND (challenge_id IS NULL OR EXISTS (
      SELECT 1 FROM public.challenges ch
      WHERE ch.id = loggedactivity.challenge_id AND ch.user_id = (select auth.uid())::text))
  );

CREATE POLICY loggedactivity_update_own ON public.loggedactivity FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())::text)
  WITH CHECK (
    user_id = (select auth.uid())::text
    AND (category_id IS NULL OR EXISTS (
      SELECT 1 FROM public.category c
      WHERE c.id = loggedactivity.category_id AND c.user_id = (select auth.uid())::text))
    AND (challenge_id IS NULL OR EXISTS (
      SELECT 1 FROM public.challenges ch
      WHERE ch.id = loggedactivity.challenge_id AND ch.user_id = (select auth.uid())::text))
  );

CREATE POLICY loggedactivity_delete_own ON public.loggedactivity FOR DELETE TO authenticated
  USING (user_id = (select auth.uid())::text);

-- ----------------------------------------------------------------------------
-- 6. Tables owned through challenges.user_id
--    (daily_challenge_metrics, behavior_patterns)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['daily_challenge_metrics', 'behavior_patterns']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_update_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete_own', tbl);

    EXECUTE format($f$
      CREATE POLICY %I ON public.%I FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.challenges ch
                     WHERE ch.id = %I.challenge_id AND ch.user_id = (select auth.uid())::text))
    $f$, tbl || '_select_own', tbl, tbl);

    EXECUTE format($f$
      CREATE POLICY %I ON public.%I FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.challenges ch
                          WHERE ch.id = %I.challenge_id AND ch.user_id = (select auth.uid())::text))
    $f$, tbl || '_insert_own', tbl, tbl);

    EXECUTE format($f$
      CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.challenges ch
                     WHERE ch.id = %I.challenge_id AND ch.user_id = (select auth.uid())::text))
      WITH CHECK (EXISTS (SELECT 1 FROM public.challenges ch
                          WHERE ch.id = %I.challenge_id AND ch.user_id = (select auth.uid())::text))
    $f$, tbl || '_update_own', tbl, tbl, tbl);

    EXECUTE format($f$
      CREATE POLICY %I ON public.%I FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.challenges ch
                     WHERE ch.id = %I.challenge_id AND ch.user_id = (select auth.uid())::text))
    $f$, tbl || '_delete_own', tbl, tbl);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 7. Chat: conversations.user_id and messages.user_id are uuid.
--    messages are checked through the owning conversation.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS conversations_select_own ON public.conversations;
DROP POLICY IF EXISTS conversations_insert_own ON public.conversations;
DROP POLICY IF EXISTS conversations_update_own ON public.conversations;
DROP POLICY IF EXISTS conversations_delete_own ON public.conversations;
CREATE POLICY conversations_select_own ON public.conversations FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY conversations_insert_own ON public.conversations FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY conversations_update_own ON public.conversations FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY conversations_delete_own ON public.conversations FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS messages_select_own ON public.messages;
DROP POLICY IF EXISTS messages_insert_own ON public.messages;
DROP POLICY IF EXISTS messages_update_own ON public.messages;
DROP POLICY IF EXISTS messages_delete_own ON public.messages;
CREATE POLICY messages_select_own ON public.messages FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.conversations c
                 WHERE c.id = messages.conversation_id AND c.user_id = (select auth.uid())));
CREATE POLICY messages_insert_own ON public.messages FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())
    AND EXISTS (SELECT 1 FROM public.conversations c
                WHERE c.id = messages.conversation_id AND c.user_id = (select auth.uid())));
CREATE POLICY messages_update_own ON public.messages FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.conversations c
                 WHERE c.id = messages.conversation_id AND c.user_id = (select auth.uid())))
  WITH CHECK (
    user_id = (select auth.uid())
    AND EXISTS (SELECT 1 FROM public.conversations c
                WHERE c.id = messages.conversation_id AND c.user_id = (select auth.uid())));
CREATE POLICY messages_delete_own ON public.messages FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.conversations c
                 WHERE c.id = messages.conversation_id AND c.user_id = (select auth.uid())));

-- ----------------------------------------------------------------------------
-- 8. alembic_version (and any unknown table): RLS enabled above, deliberately
--    NO policies -> inaccessible through the API. Only postgres/service role.
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 9. Verification (run separately; every row should show rowsecurity = true)
-- ----------------------------------------------------------------------------
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY 1;
-- SELECT tablename, policyname, roles, cmd FROM pg_policies WHERE schemaname = 'public' ORDER BY 1, 2;
-- -- Expect NO policy whose roles include {anon} or {public}.

COMMIT;
