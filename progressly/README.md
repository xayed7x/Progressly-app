# Progressly

A study timer with a 100-day sprint, study buddies, a weekly ranking and an AI coach.
See `../PROJECT.md` for the architecture and `.env.example` for every environment variable.

## Develop

```bash
npm install
cp .env.example .env.local   # fill in Supabase keys
npm run dev
npm run lint && npx tsc --noEmit && npx vitest run --pool=vmThreads && npm run build
```

## Database

SQL lives in `../migrations/` and is applied by hand, in order, in the Supabase SQL editor (001 ... 011).
No service-role key is used by the app: everything runs as the signed-in user (RLS) or through SECURITY DEFINER functions.

## Analytics (first-party)

Events are written to `app_events` through `record_event()` (migration 011). The views below are for the operator only
(run them in the Supabase SQL editor); signed-in users cannot read them. Days are UTC.

```sql
-- Daily active users (people who opened the app)
select * from analytics_dau;

-- Retention: share of each first-open cohort that came back exactly 1 / 7 / 30 days later (NULL = not yet known)
select * from analytics_retention;

-- Finished sessions per active user, per day (plus total minutes)
select * from analytics_sessions_per_active_user;

-- Invites created and accepted per inviter
select * from analytics_invites_per_inviter;

-- Funnel over the last 30 days: how many people reached each step
select name, count(distinct user_id) as people, count(*) as events
  from app_events
 where created_at > now() - interval '30 days'
 group by name
 order by people desc;
```

Events: `app_open`, `setup_completed`, `session_started`, `session_completed` (minutes), `invite_created`,
`invite_accepted` (stores the inviter), `push_enabled`, `plan_created` (ai/basic), `notification_opened` (type).
No notes, subject names or emails are stored.

## Notifications cron

`POST /api/cron/notify` runs every 15 minutes (pg_cron). Send header `x-cron-dry-run: 1` with the same secret to see
every decision without sending anything.
