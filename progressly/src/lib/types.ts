/** Minimal category reference embedded in an activity. */
export type CategoryRef = {
  id: number;
  name: string;
  color: string;
};

export type Category = CategoryRef & {
  user_id?: string;
};

/**
 * An activity as the dashboard uses it: the server shape (ActivityDto) plus the
 * local-only fields used for optimistic/offline entries (string ids, isPendingSync).
 */
export type ActivityReadWithCategory = Omit<ActivityDto, 'id' | 'category' | 'activity_date'> & {
  id: number | string;
  activity_date: string;
  category: CategoryRef | null;
  isPendingSync?: boolean;
};

export type Message = {
  id: string;
  role: 'user' | 'ai';
  content: string;
  status?: 'pending' | 'sent';
};

export type DailySummaryItem = {
  category_id: number;
  category_name: string;
  category_color: string;
  total_duration_minutes: number;
};

export interface PieChartData {
  id: number;
  name: string;
  duration: number;
  color: string;
  [key: string]: any; // Index signature for Recharts compatibility
}

export interface DailyTarget {
  id: number;
  user_id: string;
  category_name: string;
  target_hours: number;
}

// ============================================
// CHALLENGE SYSTEM TYPES
// ============================================

export type CommitmentFrequency = 'daily' | 'weekly';
export type CommitmentUnit = 'hours' | 'minutes' | null;
export type ChallengeStatus = 'active' | 'completed' | 'abandoned';
export type MoodType = 'great' | 'good' | 'okay' | 'bad' | 'terrible';
export type PatternType = 'weak_day' | 'strong_day' | 'strong_time' | 'recovery_speed' | 'failure_trigger';
export type CommitmentStatusType = 'not_started' | 'in_progress' | 'complete' | 'partial' | 'not_applicable';

/**
 * A single commitment within a challenge
 * Stored in challenges.commitments JSONB array
 */
export interface Commitment {
  id: string;
  habit: string;
  target: number | 'complete';  // number for hours-based, 'complete' for yes/no
  unit: CommitmentUnit;
  frequency: CommitmentFrequency;
  daysOfWeek?: number[];  // [0,1,2,3,4,5,6] for Sun-Sat, only for weekly
  category: string;
  categoryId?: number;
  /** Extra category names that count toward this commitment (e.g. all of the user's study subjects). */
  matchCategories?: string[];
}

/**
 * Full challenge object as stored in database
 */
export interface Challenge {
  id: string;
  user_id: string;
  name: string;
  start_date: string;  // ISO date string
  end_date: string;    // ISO date string
  duration_days: number;
  status: ChallengeStatus;
  commitments: Commitment[];
  identity_statement: string | null;
  why_statement: string | null;
  obstacle_prediction: string | null;
  success_threshold: number;
  created_at: string;
  updated_at: string;
}

/**
 * Status of a single commitment for a specific day
 * Stored in daily_challenge_metrics.commitments_status JSONB
 */
export interface CommitmentDayStatus {
  target: number | 'complete';
  actual: number | 'yes' | 'no' | 'not_scheduled';
  unit: CommitmentUnit;
  completion_pct: number | null;
  status: CommitmentStatusType;
}

/**
 * Daily challenge metrics record
 */
export interface DailyChallengeMetrics {
  id: string;
  challenge_id: string;
  date: string;  // ISO date string
  day_number: number;
  commitments_status: Record<string, CommitmentDayStatus>;
  overall_completion_pct: number;
  consistency_score: number;
  diligence_score: number;
  cumulative_consistency_rate: number;
  cumulative_diligence_rate: number;
  resilience_score: number;
  day_of_week: string | null;
  notes: string | null;
  mood: MoodType | null;
  energy_level: number | null;  // 1-5
  is_recovery_day: boolean;
  days_since_last_miss: number;
  consecutive_completion_streak: number;
  created_at: string;
  updated_at: string;
}

/**
 * Pattern data varies by type
 */
export interface WeakDayPatternData {
  day: string;
  avg_completion: number;
  sample_size: number;
}

export interface StrongTimePatternData {
  time_block: string;
  avg_duration: number;
  session_count: number;
  productivity_score: number;
}

export interface RecoverySpeedPatternData {
  avg_days_to_recover: number;
  fastest: number;
  slowest: number;
  recovery_count: number;
}

export interface FailureTriggerPatternData {
  trigger_type: string;
  value: string;
  occurrence_count: number;
  total_low_days: number;
}

export type PatternData = 
  | WeakDayPatternData 
  | StrongTimePatternData 
  | RecoverySpeedPatternData 
  | FailureTriggerPatternData;

/**
 * Behavior pattern detected by the system
 */
export interface BehaviorPattern {
  id: string;
  challenge_id: string;
  pattern_type: PatternType;
  pattern_data: PatternData;
  confidence_score: number;
  discovered_at: string;
  last_updated: string;
}

/**
 * Quick-tap activity preset
 */
export interface ActivityPreset {
  id: string;
  user_id: string;
  activity_name: string;
  category_id: number | null;
  icon: string;
  is_frequent: boolean;
  usage_count: number;
  last_used_at: string | null;
  typical_start_time: string | null;
  typical_duration_minutes: number | null;
  typical_days_of_week: number[] | null;
  created_at: string;
}

/**
 * Extended Activity type with challenge fields
 */
export type ActivityWithChallenge = ActivityReadWithCategory & {
  challenge_id: string | null;
  commitment_id: string | null;
  is_auto_logged: boolean;
};

/**
 * Input type for creating a new challenge
 */
export interface CreateChallengeInput {
  name: string;
  /** Ignored by the server (it uses the user's effective date); kept for older callers. */
  start_date?: string;
  duration_days: number;
  commitments: Commitment[];
  identity_statement?: string;
  why_statement?: string;
  obstacle_prediction?: string;
  success_threshold?: number;
}

/**
 * Progress data for a single commitment (calculated)
 */
export interface CommitmentProgress {
  commitmentId: string;
  target: number | 'complete';
  actual: number;
  percentage: number;
  status: CommitmentStatusType;
}

// ============================================
// API PAYLOAD TYPES (server <-> client contract)
// ============================================

/** Activity as returned by the server (ids are numbers in the database). */
export interface ActivityDto {
  id: number;
  activity_name: string;
  /** HH:mm:ss */
  start_time: string;
  end_time: string;
  /** When the row was created (UTC, no zone suffix). NOT the day it belongs to. */
  activity_date: string;
  /** The wake-to-wake day the activity belongs to (YYYY-MM-DD). Use THIS for daily views. */
  effective_date: string | null;
  category_id: number | null;
  category: { id: number; name: string; color: string } | null;
}

export type ChallengeState = 'active' | 'completed';

export interface ChallengeProgressDto {
  dayNumber: number;
  totalDays: number;
  daysRemaining: number;
  percentComplete: number;
  isComplete: boolean;
}

/** A challenge plus the server-computed state/day number (capped at duration_days). */
export type ChallengeView = Challenge & {
  state: ChallengeState;
  progress: ChallengeProgressDto;
};

export interface ChallengeStats {
  current_streak: number;
  longest_streak: number;
  cumulative_consistency_rate: number;
  cumulative_diligence_rate: number;
}

export interface DashboardPayload {
  timezone: string;
  /** The user's calendar date in their timezone. */
  today: string;
  /** The study day they are currently living (starts at day_start_hour). */
  effective_date: string;
  /** Local hour the study day starts (default 4). */
  day_start_hour: number;
  /** First day of the ranking/analytics week: 0 = Sunday ... 6 = Saturday (default 6). */
  week_start_day: number;
  /** Activities with effective_date >= window_start (last 60 days). */
  window_start: string;
  activities: ActivityDto[];
  categories: Category[];
  last_end_time: string | null;
  challenge: ChallengeView | null;
  today_metrics: DailyChallengeMetrics | null;
  stats: ChallengeStats | null;
  /** Study setup (subjects, targets). null until the migration is applied / the user set it up. */
  study: StudyState | null;
  /** False when migration 006 is not applied yet (buddy features hidden). */
  study_available: boolean;
}

export interface ActivityHistoryPage {
  items: ActivityDto[];
  /** Pass back as `cursor` to get the next (older) page; null when exhausted. */
  next_cursor: string | null;
}


// ============================================
// STUDY SETUP + BUDDIES
// ============================================

export interface StudyProfile {
  display_name: string;
  subjects: string[];
  daily_target_minutes: number;
  exam_date: string | null;
  show_live_status: boolean;
}

/** The profile plus the targets that apply to the day being lived and the next one. */
export interface StudyState {
  profile: StudyProfile;
  /** Minutes for the effective date (a per-day override, else the default). */
  today_target_minutes: number;
  tomorrow_target_minutes: number;
  /** True when that day has its own override rather than the default. */
  today_is_override: boolean;
  tomorrow_is_override: boolean;
}

/** Everything a buddy may see. Nothing else is ever sent to the browser. */
export interface BuddySummary {
  buddy_id: string;
  display_name: string;
  studied_minutes: number;
  target_minutes: number;
  is_live: boolean;
  live_subject: string | null;
  live_since: string | null;
  subjects_today: string[];
  room_ids: string[];
}

export interface StudyRoom {
  id: string;
  name: string;
  member_count: number;
  is_owner: boolean;
}

export interface BuddiesPayload {
  /** False until migration 006 has been applied. */
  available: boolean;
  summaries: BuddySummary[];
  rooms: StudyRoom[];
}

export type AcceptInviteStatus =
  | 'connected'
  | 'already'
  | 'room_joined'
  | 'room_full'
  | 'buddy_limit'
  | 'self'
  | 'invalid'
  | 'rate_limited';
