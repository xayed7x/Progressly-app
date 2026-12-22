# Progressly

A **study app** for students. English UI, no other languages. Study every day, fill 100 squares.

Progressly is a single Next.js 15 app on Vercel talking to Supabase (Postgres + Auth). There is no other backend.

## What it does

- **Home**: today's study time against the day's target, one Start button (subject chips), today's sessions, a 7-day streak strip that opens the 100-day grid.
- **Timer**: a session is always "study on <subject>". The running timer is stored in the database, so it follows you across devices.
- **Subjects, target, exam date**: set in Settings > Study (or the 1-minute Quick Setup). The 100-day sprint is created behind the scenes.
- **Study day**: starts at 04:00 local time (Settings > Study > "New day starts at"). "End day" ends the current day early.
- **Analytics** (study only): This week (bars vs target, total, best day), Subjects (this week vs last week), Streak (100-day grid).
- **Buddies**: invite by link or code, see each other's totals and who is studying now; study rooms up to 6 people.
- **Weekly ranking**: me + buddies by study minutes, Saturday to Friday by default (Settings > Study > "Week starts on"). A small card on Home (only with 1+ buddy) and a list in the buddies sheet. SQL `get_weekly_ranking` returns totals only (migration 009).
- **Notifications** (web push): buddy started studying, buddy joined, evening reminder, forgotten timer, Friday-night week result. Quiet hours 23:00 to 07:00, max 3 a day.
- **AI coach** (`/chat`): on by default (`NEXT_PUBLIC_COACH_ENABLED=false` hides it). 15 messages a day, enforced in SQL. Model: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`); one retry on 429/500/503 before streaming; a broken stream ends with "(answer cut off - please ask again)".
- **Plan my day** (Home): one AI call returns timed blocks (subject, minutes, start) with a Start button each. Max 3 a day (`consume_plan_request`). Falls back to a plain split when the AI is off, busy or answers badly.
- **AI notification texts**: the evening reminder, the weekly result and the opt-in morning plan (Settings > Notifications, default off) use a short AI text (max 140 chars) with the plain template as fallback. Max 3 AI texts per person per day. The model sees only the person's own numbers, subject names, days to the exam and buddy totals they can already see. Logs hold counts and status codes only.
- **Privacy & data** (Settings): Download my data (JSON), Delete my account (type DELETE; SQL `delete_my_account()` removes data and login). `/privacy` and `/terms` are plain-English pages; the contact email comes from `CONTACT_EMAIL` and is hidden until set.
- **Analytics**: first-party `app_events` (migration 011) with operator-only SQL views; queries are in `progressly/README.md`.
- **Install as an app** (PWA), light and dark theme.

Old rows of non-study categories (from the earlier life-logging version) are still in the database and are **never shown or counted**.

## Architecture

```
Browser --(cookie session)--> Route Handler / Server Action --(user's JWT)--> Supabase (RLS)
```

- The browser never queries tables. The browser Supabase client is for sign-in only.
- Server code (`progressly/src/server/*`) builds a `Ctx { supabase, userId, timeZone, dayStartHour, weekStartDay, now }` from the session cookie, so Row Level Security always applies. **No service-role key is used anywhere** (a test enforces it).
- Route Handlers (`src/app/api/*`) and Server Actions are thin wrappers over `src/server/*`.
- Things one user may not read about another (buddy totals, notification targets) go through `SECURITY DEFINER` SQL functions that return only what is allowed. Their SQL is tested against a real Postgres (PGlite).

### Layout

```
progressly-app/
  progressly/              the Next.js app
    src/app/               pages + app/api/* route handlers
    src/server/            server-only business logic
    src/lib/               pure helpers: time/, challenge/, push/, chat/, study.ts
    src/hooks/, components/
    tests/                 Vitest (includes PGlite tests of the SQL)
  migrations/              SQL applied by hand in the Supabase SQL editor, in order
  schema.sql               original table definitions
  PROJECT.md               this file
```

### Rules that matter

1. **Timezone**: each user's IANA timezone is stored in `user_settings` and sent as a cookie. "Today" is always computed in the user's timezone, never the server's.
2. **Study day** (`lib/time/effective-date.ts`): `effective date = local date of (now - day_start_hour)`. A manual End day (valid 48 h) can move it forward, at most to tomorrow. Nothing else changes the day.
3. **Study only**: `server/study-scope.ts` decides which categories count (the user's subjects plus the legacy "Study"/"Skill Development" ones). Every list and total goes through it.
4. **Challenge day number** comes from `lib/challenge/day.ts`, capped at `duration_days`.
5. **Metrics**: the server is the only writer of `daily_challenge_metrics`; a day without a row is a miss.
6. **Notifications**: `/api/cron/notify` is called every 15 minutes by Supabase pg_cron. Its SQL functions check a secret from Supabase Vault. `x-cron-dry-run: 1` returns every decision without sending. See `lib/push/`.
7. **AI coach**: per-user daily message limit enforced in SQL (`consume_chat_message()`), no message content in logs.

## Main tables

`category` (subjects), `loggedactivity` (sessions, with `effective_date`), `user_sessions` (running timer, End day), `user_settings` (timezone, day_start_hour, week_start_day), `study_profiles`, `study_day_targets`, `challenges`, `daily_challenge_metrics`, `buddy_invites`, `buddy_connections`, `study_rooms`, `study_room_members`, `push_subscriptions`, `notification_prefs`, `notification_log`, `conversations`, `messages`, `chat_usage`.

## Environment variables

See `progressly/.env.example`.

| Name | Where | Purpose |
|------|-------|---------|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Supabase |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | public / secret | Web push |
| `CRON_SECRET` | secret | Authorizes `/api/cron/notify` (same value as the Vault secret `progressly_cron_secret`) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | secret | AI coach, Plan my day, AI notification texts |
| `CONTACT_EMAIL` | server | Contact on /privacy, /terms and the web-push VAPID subject (`mailto:CONTACT_EMAIL`) |
| `NEXT_PUBLIC_COACH_ENABLED` | public | Coach is on unless this is `false` |

## Deployment

- **Vercel** deploys `progressly/` on every push to `main`.
- **Supabase**: apply `migrations/*.sql` in numeric order in the SQL editor. Add the app's `/auth/callback` to Auth > URL Configuration > Redirect URLs.
- **Cron**: migration 007 schedules the 15-minute call; create the Vault secret first (see the header of that file).

## Development

```bash
cd progressly
npm install
cp .env.example .env.local
npm run dev
npm run typecheck && npm run lint && npx vitest run --pool=vmThreads && npm run build
```
