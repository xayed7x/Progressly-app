# Migration plan: FastAPI (Render) -> Next.js only (Vercel + Supabase)

Branch: `migrate/nextjs-only`. `progressly-api/` is left untouched as the reference implementation.
Written from the code, not from the docs (PROJECT.md / PROGRESS.md are outdated).

## 0. Findings that shape the design

| # | Finding | Consequence |
|---|---------|-------------|
| 1 | `next.config.mjs` rewrites **every** `/api/:path*` to `progressly-api.onrender.com`. | Must be removed, otherwise it shadows the new route handlers (dynamic routes are matched after `afterFiles` rewrites). |
| 2 | `progressly-api/effective_date.py` is dead code (never imported). The live logic is inline in `main.py` `dashboard-bootstrap`, uses `date.today()` of the server, and treats "no sleep ended today" as "still yesterday" with **no time limit**. | Replaced by one tz-aware, tested function. |
| 3 | `GET /api/activities` and the summary endpoint filter on `activity_date` (row creation timestamp), not `effective_date`. `dashboard-bootstrap` pie compares a datetime to a date (`activity_date == today`), so it is almost always empty. | All daily views use `effective_date`. One shared summary function. |
| 4 | `dashboard-bootstrap` returns **all** activities, unbounded. | Last 60 days + paginated history. |
| 5 | Three different, inconsistent metrics writers: the Python tracker (additive, never subtracts on edit/delete, hard-coded 70 %), the browser (`metricsService.calculateDailyMetrics`, treats every numeric target as hours), and `initializeDayMetrics`. Two JSON shapes live in `commitments_status` (`{achieved, completed}` vs `{actual, completion_pct, status}`). | Server is the only writer; recompute-from-activities (idempotent). Reader normalises both legacy shapes. |
| 6 | Challenge day number is computed 5+ different ways (`ceil` vs `floor+1`, UTC vs local, uncapped). | One helper in `src/lib/challenge/day.ts`. |
| 7 | `settings/actions.ts` calls `PUT/DELETE /api/goals/{id}`; **FastAPI has no such routes** (those buttons 404 today). | Implemented in the port. |
| 8 | Onboarding "create challenge" POSTs without `end_date`, which the FastAPI model requires -> 422 today. The dashboard wizard bypasses FastAPI and inserts straight into Supabase from the browser. | Server computes `end_date`. One create path. |
| 9 | Browser talks to Supabase tables directly (`challengeService`, `metricsService`, `patternService`) with the anon key and **no RLS** is defined anywhere in the repo. | Phase 1 migration enables RLS everywhere; browser never queries tables. |
| 10 | FastAPI used a direct Postgres connection (bypasses RLS) and verified the JWT itself. | Render keeps working after RLS is enabled *as long as* its `DATABASE_URL` role is `postgres`/has `BYPASSRLS` (see report). |
| 11 | `category` delete: FK `loggedactivity.category_id -> category.id` has no `ON DELETE` action, so deleting a used category fails. | Port nulls the references first. |
| 12 | Category "exists?" check used `ilike(name)` with the raw name (wildcards `%`/`_` are interpreted). | Compare in code, case-insensitive. |
| 13 | Offline queue: `ActivityLogger` registers a `sync-queued-activities` background sync, but no service-worker handler exists. | Out of scope; listed as unfinished. |
| 14 | `conversations.user_id` / `messages.user_id` are `uuid`; every other `user_id` is `varchar`. | RLS policies differ per type. |

## 1. Endpoint mapping (old FastAPI -> new Next.js)

Auth: the Supabase session cookie (via `@supabase/ssr`). No bearer tokens from the browser, no `NEXT_PUBLIC_API_BASE_URL`.
All handlers run on the server with the **user's** session, so RLS applies. No service-role key anywhere.

| Old FastAPI | Used by | New | Notes / fixes |
|---|---|---|---|
| `GET /` , `GET /api/health` | Render keep-alive | *(dropped)* | No server to keep alive. |
| `GET /api/user/onboarding-status` | middleware, `auth/callback`, `onboarding/actions.ts` | `lib` function `hasCompletedOnboarding()`; middleware + callback call it directly; server action `checkOnboardingStatus` | Same rule (>=1 goal). |
| `POST /api/goals` | `dashboard/actions.ts`, `settings/actions.ts` | server actions `createGoal` | validated, length-capped |
| `GET /api/goals` | `settings/actions.ts` | server action `getGoals` | |
| *(missing)* `PUT/DELETE /api/goals/{id}` | `settings/actions.ts` | server actions `updateGoal`, `deleteGoal` | previously 404 |
| `GET/POST /api/targets`, `PUT/DELETE /api/targets/{id}` | `settings/actions.ts`, `analytics/actions.ts` | server actions `getDailyTargets`, `saveDailyTarget` (upsert by category), `deleteDailyTarget` | hours validated 0-24 |
| `GET /api/categories` | `useCategories`, `settings/actions.ts`, analytics | `GET /api/categories` (+ server action `getCategories`) | |
| `POST /api/categories` | `category-actions.ts`, `settings/actions.ts` | server actions `createCategory` (dedupe case-insensitive) | |
| `PUT /api/categories/{id}` | settings | server action `updateCategory` | recalculates challenge metrics (category name matching) |
| `DELETE /api/categories/{id}` | settings | server action `deleteCategory` | nulls activity/preset refs first; recalculates metrics |
| `POST /api/activities` | `activity-actions.ts` (`logActivity`) | server action `logActivity` -> `server/activities.createActivity` | **rejects `category_id` not owned by the user**; validates date/time; recalculates metrics |
| `PUT /api/activities/{id}` | `lib/apiClient.updateActivity` (EditActivityDialog) | `PUT /api/activities/[id]` | same ownership check; recalculates metrics |
| `DELETE /api/activities/{id}` | `deleteActivity` | `DELETE /api/activities/[id]` (+ server action) | recalculates metrics |
| `GET /api/activities?target_date=` | *(unused by UI)* | `GET /api/activities?date=YYYY-MM-DD` | by `effective_date`; used for days older than the 60-day window |
| *(new)* | dashboard "history" | `GET /api/activities/history?cursor=&limit=` | keyset pagination on `(effective_date desc, id desc)` |
| `GET /api/dashboard-bootstrap` | `DashboardClientPage`, `analytics/actions.ts` (x4) | `GET /api/dashboard` | last 60 days, categories, effective date, challenge (+state), today's metrics, last end time. Analytics no longer reuse it. |
| `GET /api/summary/daily/{date}` | `lib/apiClient.getDailySummary`, `dashboard/insights/page.tsx` | `GET /api/summary/daily/[date]` | by `effective_date`, includes uncategorised, no silent normalisation |
| `POST /api/end-day` | `DashboardClientPage.handleEndDay` | `POST /api/end-day` | date validated against the user's local today |
| `GET/POST/DELETE /api/timer/active` | `QuickTapLogging` | `GET/POST/DELETE /api/timer/active` | validated payload; no bogus "end day" row creation side effects |
| `POST /api/challenges` | onboarding page; dashboard wizard (via Supabase direct) | `POST /api/challenges` | server computes `end_date`; creates new, then abandons previous active |
| `GET /api/challenges/active` | settings, analytics | `GET /api/challenges/active` + server action `getActiveChallenge` | auto-completes when user's today > end_date |
| `PUT /api/challenges/{id}` | settings | server action `updateChallenge` | recalculates metrics (commitments may change) |
| `POST /api/challenges/{id}/abandon` | settings | server action `abandonChallenge` | |
| `DELETE /api/challenges/{id}` | *(unused)* | `DELETE /api/challenges/[id]` | |
| *(browser -> Supabase)* `daily_challenge_metrics` reads | `HeatmapCalendar`, `useChallenges` | `GET /api/challenges/[id]/metrics` | |
| *(browser -> Supabase)* metrics upsert / mood / notes | `EndOfDaySummary` | server action `completeDayReview` | server computes everything; user supplies mood/energy/notes only |
| *(browser -> Supabase)* `behavior_patterns` | `patternService` / `PatternInsights` (not rendered) | `GET /api/challenges/[id]/patterns` + `server/patterns.ts` | component stays unrendered |
| `GET /api/chat/history` | chat page (via `fetcher`) | `GET /api/chat/history` | |
| `POST /api/chat` (stream) | `useChatStream` | `POST /api/chat` (stream, `@google/genai`) | last 10 messages as multi-turn; daily limit 30; safe errors |
| `POST /api/jobs/cleanup-activities` | disabled GH workflow | *(dropped)* | was a no-op |

Pages / middleware:

| Item | Change |
|---|---|
| `middleware.ts` | `@supabase/ssr`; protects `/dashboard`, `/analytics`, `/settings`, `/chat`, `/onboarding` (old matcher listed `/account`, `/goals` and **missed `/analytics` and `/settings`**); onboarding check done with a direct DB read. |
| `auth/callback/route.ts` | `exchangeCodeForSession` with the ssr client; onboarding check direct. |
| `app/layout.tsx` + `SessionContextProvider` | replaced by a tiny `AuthProvider` (`useUser`) on the ssr browser client (auth only: sign-in/out + session; **no table queries from the browser**). |
| `lib/fetcher.ts`, `hooks/useCategories.ts` | same-origin `fetch`, cookies, no bearer. |
| `next.config.mjs` | rewrite to Render removed. |

## 2. New code layout (frontend app only)

```
src/lib/supabase/{server,client,middleware}.ts   @supabase/ssr
src/lib/time/                                    tz helpers (date-fns-tz): userToday, effectiveDate, durations
src/lib/challenge/{day,commitments,metrics}.ts   pure logic (shared by server + client, unit tested)
src/server/*.ts                                  data access, take a supabase client + userId (server only)
src/app/api/**/route.ts                          route handlers
migrations/004_enable_rls.sql                    RLS + policies
migrations/005_user_settings_and_chat_usage.sql  timezone store, chat usage counter + RPC
```

## 3. Product decisions I had to take (please review; each is a one-line constant/change)

1. **Day rollover when no sleep is logged**: until local **12:00** the user stays in the previous wake-to-wake day if they have not logged night sleep or any activity for the new calendar date; from 12:00 the new date starts. (Old code: "yesterday" forever.) Constant `ROLLOVER_HOUR` in `src/lib/time/effective-date.ts`.
2. **Night sleep** = category named "Sleep" (case-insensitive), >= 2 h, ending between 04:00 and 12:00 (same rule the old code documented).
3. **Commitment matching** = activity category equals the commitment's `categoryId`, or its `category` name (case-insensitive). The Python tracker also matched `habit` as a substring of the activity name; the dashboard UI never did. I chose the UI behaviour (a "study" habit should not be satisfied by an activity named "study music playlist" in Leisure).
4. **Success day** = `overall_completion_pct >= challenge.success_threshold` (old tracker hard-coded 70).
5. **Streak "current"** counts back from the user's effective date; today does not break the streak while it is still below threshold (counts back from yesterday in that case).
6. **Completed challenge screen** shows until the user starts a new one (most recent challenge, status `completed`, no active one).
7. **Zero-length activities** (start == end) are rejected; overnight (end < start) is allowed.
8. **Service role key**: not used anywhere (no cron needed: completion is evaluated lazily). So there is nothing to set in Vercel.
