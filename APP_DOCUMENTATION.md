# Progressly - Application Documentation

## Table of Contents
1. [Project Overview](#project-overview)
2. [What It Does](#what-it-does)
3. [Technical Architecture](#technical-architecture)
4. [File Count](#file-count)
5. [Key Features](#key-features)
6. [Database Models](#database-models)
7. [API Endpoints](#api-endpoints)
8. [Frontend Structure](#frontend-structure)
9. [AI Features](#ai-features)

---

## Project Overview

**Progressly** is a personal productivity and time-tracking application that helps users log their daily activities, set goals, complete consistency challenges, and visualize their progress over time.

### Core Concept
The app uses a **"Wake-up to Wake-up" day cycle** - instead of tracking time from midnight to midnight, it tracks from when you wake up to when you wake up the next day. This reflects natural sleep patterns and provides a more psychologically accurate view of daily productivity.

---

## What It Does

### Primary Functions
1. **Activity Logging** - Log daily activities with start/end times, categories, and duration
2. **Challenge System** - Create and track 100-day consistency challenges
3. **AI Coaching** - Get psychology-informed coaching and motivation from an AI assistant
4. **Analytics** - View trends, patterns, and comparisons against targets
5. **Goal Setting** - Set big dream goals and daily time allocation targets per category

### User Experience
- Users log activities throughout their day (Work, Study, Exercise, Sleep, etc.)
- The app calculates totals and shows visual progress
- Users can start "100-day challenges" with commitments they want to build
- The AI coach provides personalized support based on their data
- Analytics show weekly/monthly trends and behavioral patterns

---

## Technical Architecture

### Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | Next.js 15 (App Router), TypeScript, TailwindCSS, Recharts |
| **Backend** | FastAPI (Python), SQLModel |
| **Database** | PostgreSQL (Supabase) |
| **Auth** | Supabase Auth (Google OAuth) |
| **Hosting** | Frontend: Vercel, Backend: Render |
| **AI** | Google Gemini 2.5 Flash |

### Directory Structure

```
progressly-app/
├── progressly/                      # Next.js Frontend
│   └── src/app/
│       ├── dashboard/               # Main activity tracking + Challenge Dashboard
│       ├── analytics/               # Analytics & Insights
│       ├── settings/                # Unified Settings
│       ├── chat/                    # AI chat feature
│       ├── auth/                    # Authentication
│       └── onboarding/              # New user onboarding
│
├── progressly-api/                  # FastAPI Backend
│   ├── main.py                      # Main API entry + routers
│   ├── models.py                    # SQLModel database models
│   ├── routers/                     # API route modules
│   │   ├── ai.py                    # AI chat endpoints
│   │   ├── challenges.py             # Challenge CRUD
│   │   ├── categories.py            # Category management
│   │   ├── targets.py               # Daily targets
│   │   └── jobs.py                  # Background jobs
│   ├── services/
│   │   ├── ai_context_builder.py    # AI context building
│   │   └── challenge_tracker.py     # Challenge progress tracking
│   └── alembic/                     # Database migrations
│
├── schema.sql                       # Database schema reference
├── PROJECT.md                       # Project constitution
└── PROGRESS.md                      # Development progress log
```

---

## File Count

| Category | Files |
|----------|-------|
| Source Files (Python, TypeScript, JSON, SQL, MD) | ~159 |
| **Total Project Files** | ~159 source files |

### Breakdown by Type
- **Python files**: Backend API, models, routers, services
- **TypeScript/TSX files**: Frontend components, pages, actions
- **JSON files**: Package configs, manifest files
- **SQL files**: Database migrations, schema
- **MD files**: Documentation (PROJECT.md, design-inspiration.md, etc.)

---

## Key Features

### 1. Challenge System (100-Day Challenges)
- **Challenge Setup Wizard** - 5-step flow to create a new challenge
  - Name the challenge
  - Set duration (100 days default)
  - Define commitments (activities to track)
  - Write identity statement ("I am someone who...")
  - Write why statement ("I want to...")
- **Challenge Dashboard** - Shows active challenge, progress ring, today's commitments
- **Progress Tracking** - Day-by-day metrics, completion rates, streaks
- **Abandon/Complete** - Users can abandon or complete challenges early
- **Psychology-Informed** - Uses AVE prevention, identity reinforcement

### 2. Activity Logging
- **Quick Tap Logging** - One-tap timer-based activity start/stop
- **Voice Logging** - Speech-to-text activity entry using Web Speech API
- **Manual Entry** - Form with animated placeholders
- **Category Color Coding** - Visual distinction between categories
- **Overnight Activity Detection** - Handles activities that cross midnight
- **Auto-save** - Activities are saved with effective_date for wake-up cycle

### 3. Dashboard
- **Challenge Header** - Current challenge name & progress ring
- **Coach Insight** - AI-generated daily motivation widget
- **Log Center** - Quick Log tab + Manual Entry tab
- **Today's Commitments** - Target activities for active challenge
- **Day Selector** - Navigate between dates with End My Day button
- **Activity List** - Scrollable list of daily activities
- **Daily Summary Chart** - Pie chart and bar chart visualization
- **Dual Ring Progress** - Challenge progress + daily progress rings
- **Heatmap Calendar** - GitHub-style activity visualization
- **End of Day Summary** - Daily recap modal

### 4. Analytics Dashboard
- **Overview Tab** - Today/Week/Month totals, daily average, top categories
- **Trends Tab** - Line chart (30 days), bar chart (weekly comparison)
- **Patterns Tab** - Behavioral insights (currently static)
- **Comparison Tab** - Target vs Actual with progress bars

### 5. Settings Page (Unified)
- **Profile Tab** - User info, logout
- **Challenge Tab** - Edit name, view commitments, abandon challenge
- **Categories Tab** - Add/delete categories with color picker
- **Goals Tab** - Big dream goal, daily targets per category

### 6. Categories
- **Default Categories**: Work, Study, Exercise, Leisure, Sleep, Social, Self-care, Other, Spiritual, Skill, Health, Family, Eating
- **Custom Categories** - Create new categories with color picker
- **Delete with Warning** - Warning before delete (activities become uncategorized)

### 7. Daily Targets
- Set hourly targets per category (e.g., 8 hours Work, 1 hour Exercise)
- Progress tracking against targets
- Visual comparison in Analytics

### 8. AI Chat (Progresso - The Coach)
- **Psychology-Informed Coaching**:
  - AVE Prevention (Abstinence Violation Effect) - External attribution for setbacks
  - Identity Reinforcement - References user's challenge identity statement
  - Pattern-Based Advice - Uses specific data from behavioral patterns
  - Asymmetric Celebration - Big celebrations for milestones and resilience
- **Comprehensive Context Building**:
  - Challenge info (name, day X/Y, commitments, identity/why statements)
  - Today's progress per commitment
  - Last 7 days summary with visual indicators
  - Current & longest streak calculations
  - Goals and daily targets
- **Concise, Actionable Responses** - 2-3 sentences for simple questions
- **Conversation History** - Persistent chat history

### 9. Authentication
- Supabase Auth with Google OAuth
- Protected routes via middleware
- Email verification
- Cross-device sync via user_sessions table

---

## Database Models

### Core Tables

| Table | Purpose |
|-------|---------|
| `goal` | User goals from onboarding |
| `category` | Activity categories (Work, Sleep, etc.) |
| `logged_activity` | Individual activity entries with `effective_date` |
| `daily_target` | Daily time targets per category |
| `user_sessions` | Cross-device sync for End My Day + active timer |
| `challenges` | 100-day consistency challenges |
| `daily_challenge_metrics` | Daily stats for challenges |
| `conversations` | AI chat conversations |
| `messages` | Chat messages |

### Key Relationships
- `LoggedActivity` → `Category` (many-to-one)
- `Message` → `Conversation` (many-to-one)
- `DailyChallengeMetrics` → `Challenge` (many-to-one)

---

## API Endpoints

### Dashboard
- `GET /api/dashboard-bootstrap` - All data for dashboard

### Activities
- `GET /api/activities?target_date=YYYY-MM-DD` - Activities for date
- `GET /api/activities?days=N` - Last N days of activities
- `POST /api/activities` - Create activity
- `PUT /api/activities/{id}` - Update activity
- `DELETE /api/activities/{id}` - Delete activity

### Categories
- `GET /api/categories` - User's categories
- `POST /api/categories` - Create category
- `PUT /api/categories/{id}` - Update category
- `DELETE /api/categories/{id}` - Delete category

### Challenges
- `GET /api/challenges/active` - Active challenge
- `POST /api/challenges` - Create challenge
- `PUT /api/challenges/{id}` - Update challenge
- `POST /api/challenges/{id}/abandon` - Abandon challenge
- `DELETE /api/challenges/{id}` - Delete challenge

### Targets
- `GET /api/targets` - User's daily targets
- `POST /api/targets` - Create/update target
- `DELETE /api/targets/{id}` - Delete target

### Goals
- `GET /api/goals` - User's goals
- `POST /api/goals` - Create goal

### AI
- `POST /api/chat` - Send message to AI coach (streaming)
- `GET /api/chat/history` - Get chat history
- `POST /api/ai/daily-insight` - Generate daily insight

### Sessions (Cross-Device)
- `POST /api/end-day` - End My Day (set effective date)
- `GET /api/timer/active` - Get active quick-tap timer
- `POST /api/timer/active` - Set active timer
- `DELETE /api/timer/active` - Clear timer

---

## Frontend Structure

### Pages (Routes)
| Route | Description |
|-------|-------------|
| `/` | Landing page |
| `/login` | Login page |
| `/auth/callback` | OAuth callback |
| `/auth/verify` | Email verification |
| `/onboarding` | New user onboarding |
| `/dashboard` | Main activity tracking |
| `/analytics` | Analytics dashboard |
| `/chat` | AI chat with Progresso |
| `/settings` | Unified settings |
| `/contact` | Contact page |
| `/features` | Features showcase |

### Key Components
- **ChallengeDashboard** - Main dashboard when challenge active
- **ChallengeSetup** - Wizard to create new challenge
- **QuickTapLogging** - One-tap timer logging
- **VoiceLogging** - Speech-to-text logging
- **ActivityLogger** - Manual activity form
- **DaySelector** - Day navigation + End My Day
- **ActivityCard** - Individual activity display
- **DailySummaryChart** - Pie/Bar chart
- **HeatmapCalendar** - GitHub-style activity calendar
- **DualRingProgress** - Challenge/daily progress rings
- **EndOfDaySummary** - Daily recap modal
- **DailyCoachInsight** - AI motivation widget
- **PatternInsights** - Detected patterns display

### UI/Design System
- **Primary Color**: Accent (golden/amber `#f5c542`)
- **Background**: Black with gradient blurs
- **Glass Effect**: `bg-gray-900/50 backdrop-blur-xl`
- **Font**: Custom serif headings, sans-serif body

---

## AI Features

### AI Coach "Progresso"
- **Name**: Progresso - A supportive personal productivity coach
- **Creator**: Zayed bin Hamid
- **Model**: Google Gemini 2.5 Flash
- **System Prompt**: Psychology-informed coaching with AVE prevention

### Context Building
The AI receives comprehensive context about the user:
1. **Challenge Info** - Name, duration, commitments, identity statement, why statement
2. **Progress Data** - Today's progress, 7-day summary, streaks
3. **Activity Data** - Last 30 days of activities grouped by day
4. **Goals** - User's big dream goals
5. **Targets** - Daily time allocation targets

### Response Style
- **Concise**: 2-3 sentences for simple questions
- **Direct**: Actionable advice, not generic motivation
- **Data-Driven**: Uses specific numbers from user's data
- **Curious**: Asks clarifying questions when needed
- **Emoji Sparing**: 1-2 max per response

### Behavioral Guardrails
- Avoids shame/guilt - frames setbacks as DATA
- Prevents AVE - external attribution for misses
- Celebrates asymmetrically - big celebration for milestones
- Uses pattern-based advice from actual user data

---

## Environment Variables

### Frontend (`.env.local`)
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_API_BASE_URL=
```

### Backend (`.env`)
```
DATABASE_URL=
SUPABASE_URL=
SUPABASE_ANON_KEY=
FRONTEND_URL=
CLEANUP_SECRET_TOKEN=
ANTHROPIC_API_KEY= (for Google Gemini)
```

---

## Deployment

### Frontend (Vercel)
- Auto-deploys from `main` branch
- Domain: https://progressly-app.vercel.app/

### Backend (Render)
- Auto-deploys from `main` branch
- Uses uvicorn with gunicorn

---

## Development

### Running Locally

**Frontend:**
```bash
cd progressly
npm install
npm run dev
```

**Backend:**
```bash
cd progressly-api
pip install -r requirements.txt
python run.py
```

---

## Important Notes

1. **Day Boundary Logic**: Always consider wake-up to wake-up, not midnight
2. **Single Active Challenge**: Only one challenge can be active at a time
3. **Categories**: "Sleep" category is special - triggers day detection
4. **Time Format**: API uses 24-hour format (HH:MM:SS)
5. **Patterns Tab**: Currently shows static insights (to be made dynamic)

---

*Document generated: April 2026*
