# Progressly - Project Constitution

> **Last Updated:** Next.js-only migration (branch `migrate/nextjs-only`)
> 
> This is the single source of truth for the Progressly application. Review this file for full context before making any changes.

---

## 📋 Overview

**Progressly** is a personal productivity and time-tracking application that allows users to log their daily activities, set goals, complete challenges, and visualize their progress. Features include **100-day consistency challenges**, **AI coaching**, and **"Wake-up to Wake-up"** day cycle that reflects natural sleep patterns.

---

## 🏗️ Architecture

**One app.** Progressly is a single Next.js 15 application on Vercel talking to Supabase (Postgres + Auth). There is no separate backend. (`progressly-api/` is the retired FastAPI service, kept only as a reference until the migration is confirmed; see MIGRATION_PLAN.md.)

### Tech Stack

| Layer | Technology |
|-------|------------|
| **App** | Next.js 15 (App Router, Route Handlers, Server Actions), TypeScript, Tailwind, SWR |
| **Database** | PostgreSQL on Supabase, **Row Level Security on every table** |
| **Auth** | Supabase Auth (Google OAuth) via `@supabase/ssr` (cookie session) |
| **AI coach** | Gemini 2.5 Flash via `@google/genai`, streamed from a Route Handler |
| **Hosting** | Vercel (app) + Supabase (data/auth) |
| **Tests / CI** | Vitest; GitHub Actions runs lint, type-check, tests on pull requests |

### How data flows
```
Browser ──(cookie session)──> Route Handler / Server Action ──(user's JWT)──> Supabase (RLS)
```
- The browser **never queries tables**. The browser Supabase client is used for sign-in only.
- Server code (`src/server/*`) builds a `Ctx { supabase, userId, timeZone, now }` from the session cookie, so RLS always applies. The service-role key is **not used anywhere**.
- Route Handlers (`src/app/api/*`) and Server Actions are thin wrappers over `src/server/*`.

### Directory Structure
```
progressly-app/
├── progressly/                  # the Next.js app (the whole product)
│   ├── src/
│   │   ├── app/                 # pages + app/api/* Route Handlers
│   │   ├── server/              # server-only business logic (activities, challenges,
│   │   │   │                    #   metrics, dashboard, analytics, ...)
│   │   │   └── chat/            # AI coach: quota, conversation, context, streaming
│   │   ├── lib/
│   │   │   ├── supabase/        # @supabase/ssr clients (server, browser, middleware)
│   │   │   ├── time/            # timezone + effective-date (wake-to-wake) logic
│   │   │   ├── challenge/       # day number, commitments, streaks (pure, shared)
│   │   │   └── chat/            # prompt, context builder, limits (pure)
│   │   ├── hooks/, components/
│   │   └── middleware.ts        # session refresh + route protection
│   └── tests/                   # Vitest
├── migrations/                  # SQL applied manually in the Supabase SQL editor
├── progressly-api/              # RETIRED FastAPI backend (reference only)
├── schema.sql, MIGRATION_PLAN.md, PROGRESS.md, PROJECT.md
```

### Key rules
1. **Timezone:** each user's IANA timezone is stored (`user_settings`) and sent as a cookie. "Today" and the effective date are always computed in the user's timezone - never the server clock.
2. **Effective date** (`loggedactivity.effective_date`) decides which day an activity belongs to; `activity_date` is only the row creation time.
3. **Challenge day number** comes from one helper (`lib/challenge/day.ts`), capped at `duration_days`. Past the end date the challenge becomes `completed`.
4. **Metrics:** the server is the only writer of `daily_challenge_metrics`, recalculated from activities whenever one is created, updated or deleted. A day without a row is a miss for streaks.
5. **Ownership:** a `category_id` must belong to the caller (checked in code and by RLS).
6. **AI coach:** 30 messages/user/day (enforced by the `consume_chat_message()` SQL function), 1024 max output tokens, last 10 messages as history, no message content in logs.

---

## 🗃️ Database Models---

## 🗃️ Database Models

### Core Tables

| Table | Purpose |
|-------|---------|
| `goal` | User goals (onboarding) |
| `category` | Activity categories (Work, Sleep, etc.) |
| `logged_activity` | Individual activity entries with `effective_date` |
| `daily_target` | Daily time targets per category |
| `user_sessions` | End My Day state for cross-device sync |
| `challenges` | 100-day consistency challenges |
| `daily_challenge_metrics` | Daily stats for challenges |
| `behavior_patterns` | Detected user patterns |
| `conversations` | AI chat conversations |
| `study_profiles` | Study setup: subjects, daily target, exam date, privacy flags (migration 006) |
| `study_day_targets` | Per-day target overrides ("today" / "tomorrow") |
| `buddy_invites`, `buddy_connections` | 6-char invite codes; mutual buddy pairs (one row per pair) |
| `study_rooms`, `study_room_members` | Study rooms, max 6 people |
| `messages` | Chat messages |

### Key Relationships

- `LoggedActivity` → `Category` (many-to-one)
- `Message` → `Conversation` (many-to-one)
- `DailyChallengeMetrics` → `Challenge` (many-to-one)

---

## ✨ Implemented Features

### 1. Challenge System (NEW)
- **100-day consistency challenges**
- Challenge setup wizard (duration, commitments)
- Challenge Dashboard with progress tracking
- Abandon/complete challenge functionality
- Day-by-day metrics and completion rates

### 2. Activity Logging
- Log activities with name, start/end time, category
- **Quick Tap Logging** - One-tap timer-based logging
- **Voice Logging** - Speech-to-text activity entry
- Manual entry with animated placeholders
- Automatic overnight activity detection
- Category color coding

### 3. Dashboard
- **Coach Insight** - AI-generated daily motivation
- **Challenge Header** - Current challenge & progress
- **Log Center** - Quick Log & Manual Entry tabs
- **Today's Commitments** - Target activities
- **Day Selector** - Navigation between dates
- **Activity List** - Daily logged activities
- **Daily Summary Chart** - Pie/Bar chart visualization
- **Overall Progress** - Dual ring indicators
- **Heatmap Calendar** - GitHub-style activity viz
- **End of Day Summary** - Daily recap modal

### 4. Analytics Dashboard (NEW)
- **Overview Tab** - Today/Week/Month totals, daily average, top categories
- **Trends Tab** - Line chart (30 days), Bar chart (weekly comparison)
- **Patterns Tab** - Behavioral insights
- **Comparison Tab** - Target vs Actual with progress bars

### 5. Settings Page (NEW - Unified)
- **Profile Tab** - User info, logout
- **Challenge Tab** - Edit name, view commitments, abandon
- **Categories Tab** - Add/delete categories
- **Goals Tab** - Big dream goal, daily targets per category

### 6. Categories
- Default: Work, Study, Exercise, Leisure, Sleep, Social, Self-care, Other, Spiritual, Skill, Health, Family, Eating
- Custom category creation with color picker
- Delete with warning (activities become uncategorized)

### 7. Daily Targets
- Set hourly targets per category
- Progress tracking against targets
- Visual comparison in Analytics

### 8. AI Chat (Enhanced)
- **Psychology-Informed Coaching**
  - AVE Prevention (Abstinence Violation Effect) - External attribution for setbacks
  - Identity Reinforcement - References user's challenge identity statement
  - Pattern-Based Advice - Uses specific data from behavioral patterns
  - Asymmetric Celebration - Big celebrations for milestones and resilience
- **Comprehensive Context Building**
  - Challenge info (name, day X/Y, commitments, identity/why statements)
  - Today's progress per commitment
  - Last 7 days summary with visual indicators
  - Current & longest streak calculations
  - Goals and daily targets
- **Concise, Actionable Responses** - 2-3 sentences for simple questions
- Conversation history persistence

### 9. Authentication
- Supabase Auth with Google OAuth
- Protected routes via middleware
- Email verification

---

### 10. Study Buddies (branch `feature/study-buddy`)
- **Quick setup** (one screen: daily hours, exam date, subjects) creates the default 100-day sprint behind the scenes; the full wizard is "Advanced".
- **Home**: today vs target bar + each buddy's bar + live "studying now" dot, one Start button (subject chips, last subject preselected), collapsed sessions, 7-day streak strip -> 100-day grid sheet.
- **Buddies**: invite by link or 6-character code (`/invite/[code]`), mutual connection, study rooms up to 6.
- **Privacy**: buddies only ever receive daily total, target, live status + subject name, subject names studied. The ONLY read path is the SECURITY DEFINER function `get_buddy_summaries(date)` (migrations/006_study_buddies.sql); `tests/buddy-privacy.test.ts` runs the real SQL in PGlite.
- **Share card**: `/api/og/share?d=&m=&n=` (public, URL-only data, no DB reads).
- Until migration 006 is applied the app hides buddy UI and falls back to the old wizard (`study_available: false`).

---

## 🧭 Navigation

### Mobile Bottom Nav (4 items)
| Icon | Label | Route |
|------|-------|-------|
| 🏠 | Home | `/dashboard` |
| 📊 | Analytics | `/analytics` |
| 💬 | Chat | `/chat` |
| ⚙️ | Settings | `/settings` |

---

## 🔗 API (Next.js Route Handlers)

`GET /api/dashboard`, `GET|POST /api/activities`, `GET /api/activities/history`, `PUT|DELETE /api/activities/[id]`,
`GET|POST /api/categories`, `POST /api/challenges`, `GET /api/challenges/active`, `DELETE /api/challenges/[id]`,
`GET /api/challenges/[id]/metrics`, `POST /api/challenges/[id]/review`, `GET /api/challenges/[id]/patterns`,
`GET /api/summary/daily/[date]`, `POST /api/end-day`, `GET|POST|DELETE /api/timer/active`, `POST /api/user/timezone`,
`POST /api/chat` (streaming), `GET /api/chat/history`.
Goals, targets, settings, analytics and onboarding use Server Actions. Full old->new mapping: MIGRATION_PLAN.md.

---

## 🎨 UI Components

### Dashboard Components
| Component | Purpose |
|-----------|---------|
| `ChallengeDashboard` | Main dashboard when challenge active |
| `ChallengeSetup` | Wizard to create new challenge |
| `QuickTapLogging` | One-tap timer logging |
| `VoiceLogging` | Speech-to-text logging |
| `ActivityLogger` | Manual activity form |
| `DaySelector` | Day navigation + End My Day |
| `ActivitiesWrapper` | Activity list container |
| `ActivityCard` | Individual activity display |
| `DailySummaryChart` | Pie/Bar chart |
| `HeatmapCalendar` | GitHub-style activity calendar |
| `DualRingProgress` | Challenge/daily progress rings |
| `EndOfDaySummary` | Daily recap modal |
| `DailyCoachInsight` | AI motivation widget |
| `PatternInsights` | Detected patterns display |

### Design System
- **Primary Color:** Accent (golden/amber `#f5c542`)
- **Background:** Black with gradient blurs
- **Glass Effect:** `bg-gray-900/50 backdrop-blur-xl`
- **Font:** Custom serif headings, sans-serif body

---

## 🔒 Environment Variables

See `progressly/.env.example`.
```
NEXT_PUBLIC_SUPABASE_URL=        # public
NEXT_PUBLIC_SUPABASE_ANON_KEY=   # public
GEMINI_API_KEY=                  # SERVER-ONLY secret
```

---

## 📝 Recent Changes Log

### December 20, 2024 - **AI Coach Enhancement** ✅

**Psychology-Informed Coaching:**
- AVE Prevention (Abstinence Violation Effect) - External attribution for setbacks
- Identity Reinforcement - References user's challenge identity statement
- Pattern-Based Advice - Data-driven, not generic motivation
- Asymmetric Celebration - Milestone and resilience recognition

**New Files:**
- `services/ai_context_builder.py` - Comprehensive context builder
- `utils/metrics.py` - Streak calculation utilities

**Modified:**
- `routers/ai.py` - Enhanced system prompt + context integration

---

### December 20, 2024 - **Phase 11: Analytics Dashboard** ✅

**New Features:**
| Feature | Description |
|---------|-------------|
| **Analytics Page** | `/analytics` with 4 tabs: Overview, Trends, Patterns, Comparison |
| **Settings Page** | Unified `/settings` replaces `/goals` and `/account` |
| **Bottom Nav Update** | 4 items: Home, Analytics, Chat, Settings |

**API Additions:**
- `PUT /api/categories/{id}` - Update category
- `DELETE /api/categories/{id}` - Delete category
- `PUT /api/challenges/{id}` - Update challenge
- `POST /api/challenges/{id}/abandon` - Abandon challenge

**Deleted Pages:**
- `/goals` → Merged into `/settings` (Goals tab)
- `/account` → Merged into `/settings` (Profile tab)

### December 20, 2024 - **Challenge System + Dashboard Overhaul**

- Implemented 100-day consistency challenge system
- Created ChallengeSetup wizard (5-step flow)
- Built ChallengeDashboard with "Action-First" layout
- Integrated QuickTapLogging with cross-device timer sync
- Added VoiceLogging with Web Speech API
- Created HeatmapCalendar, DualRingProgress, EndOfDaySummary
- Fixed various z-index and styling issues

### December 20, 2024 - **Effective Date System Upgrade**

- Cross-device sync via `user_sessions` table
- End My Day button with lock mechanism
- Timezone-safe date formatting
- `effective_date` column for psychological day assignment

---

## 🚀 Deployment

- **Vercel** auto-deploys the `progressly/` app (set the three env vars above). Preview deployments work for branches.
- **Supabase:** apply `migrations/004_enable_rls.sql`, `005_user_settings_and_chat_usage.sql`, then `006_study_buddies.sql` (SQL editor, in that order). Add the preview/production domain's `/auth/callback` to Auth -> URL Configuration -> Redirect URLs.

---

## 🛠️ Development

```bash
cd progressly
npm install
cp .env.example .env.local   # fill in the values
npm run dev
npm test           # vitest
npm run typecheck
npm run lint
```

---

## 📌 Important Notes

1. **Day Boundary Logic:** Always consider wake-up to wake-up, not midnight
2. **Single Active Challenge:** Only one challenge can be active at a time
3. **Categories:** "Sleep" category is special - triggers day detection
4. **Time Format:** API uses 24-hour format (HH:MM:SS)
5. **Not rendered yet:** VoiceLogging, PatternInsights and DailyCoachInsight exist but are intentionally unmounted (not functional).

---

> **To update this document:** After implementing new features, add them to the appropriate section above.

