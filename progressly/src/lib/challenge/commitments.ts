/**
 * Pure commitment-progress logic. The SAME function computes:
 *  - what the dashboard shows,
 *  - what the server writes into daily_challenge_metrics,
 *  - what the analytics history and AI context report,
 * so the numbers can never disagree.
 */
import { durationMinutes, weekdayIndex } from '@/lib/time';
import type { Commitment, CommitmentDayStatus, CommitmentStatusType } from '@/lib/types';

export interface ActivityForProgress {
  start_time: string;
  end_time: string;
  category_id: number | null;
  category_name: string | null;
}

export function commitmentAppliesOn(commitment: Commitment, date: string): boolean {
  if (commitment.frequency !== 'weekly') return true;
  const days = commitment.daysOfWeek;
  // A weekly commitment with no days listed is treated as every day.
  if (!days || days.length === 0) return true;
  return days.includes(weekdayIndex(date));
}

/** Category match: by id when the commitment stores one, else by name (case-insensitive). */
export function activityMatchesCommitment(
  activity: ActivityForProgress,
  commitment: Commitment
): boolean {
  if (
    commitment.categoryId !== undefined &&
    commitment.categoryId !== null &&
    activity.category_id !== null &&
    Number(commitment.categoryId) === activity.category_id
  ) {
    return true;
  }
  if (!activity.category_name) return false;
  const name = activity.category_name.trim().toLowerCase();
  if (commitment.category && commitment.category.trim().toLowerCase() === name) return true;
  return !!commitment.matchCategories?.some((c) => c.trim().toLowerCase() === name);
}

function statusFor(pct: number): CommitmentStatusType {
  if (pct <= 0) return 'not_started';
  if (pct >= 100) return 'complete';
  if (pct >= 50) return 'partial';
  return 'in_progress';
}

/** Target expressed in minutes (hours -> *60). `complete`/unit-less targets return null. */
function targetMinutes(commitment: Commitment): number | null {
  if (commitment.target === 'complete') return null;
  const target = Number(commitment.target);
  if (!Number.isFinite(target) || target <= 0) return null;
  return commitment.unit === 'minutes' ? target : target * 60;
}

export interface DayProgress {
  statuses: Record<string, CommitmentDayStatus>;
  /** Mean completion of the commitments that apply that day, 0-100 (1 decimal). */
  overallPct: number;
  /** 100 if at least one activity matched a commitment, else 0. */
  consistency: number;
  /** Currently equal to overallPct (kept as its own column for the UI). */
  diligence: number;
  applicableCount: number;
}

export function computeDayProgress(
  commitments: Commitment[],
  activities: ActivityForProgress[],
  date: string
): DayProgress {
  const statuses: Record<string, CommitmentDayStatus> = {};
  let total = 0;
  let applicable = 0;
  let anyMatch = false;

  for (const commitment of commitments) {
    if (!commitment.id) continue;

    if (!commitmentAppliesOn(commitment, date)) {
      statuses[commitment.id] = {
        target: commitment.target,
        actual: 'not_scheduled',
        unit: commitment.unit ?? null,
        completion_pct: null,
        status: 'not_applicable',
      };
      continue;
    }

    const matched = activities.filter((a) => activityMatchesCommitment(a, commitment));
    if (matched.length > 0) anyMatch = true;

    const targetMin = targetMinutes(commitment);
    if (commitment.target === 'complete' || targetMin === null) {
      const done = matched.length > 0;
      statuses[commitment.id] = {
        target: 'complete',
        actual: done ? 'yes' : 'no',
        unit: null,
        completion_pct: done ? 100 : 0,
        status: done ? 'complete' : 'not_started',
      };
      total += done ? 100 : 0;
    } else {
      const minutes = matched.reduce((sum, a) => sum + durationMinutes(a.start_time, a.end_time), 0);
      const pct = Math.min((minutes / targetMin) * 100, 100);
      const unit = commitment.unit === 'minutes' ? 'minutes' : 'hours';
      statuses[commitment.id] = {
        target: Number(commitment.target),
        actual: unit === 'minutes' ? Math.round(minutes) : Math.round((minutes / 60) * 100) / 100,
        unit,
        completion_pct: Math.round(pct),
        status: statusFor(pct),
      };
      total += pct;
    }
    applicable++;
  }

  const overall = applicable > 0 ? Math.round((total / applicable) * 10) / 10 : 0;
  return {
    statuses,
    overallPct: overall,
    consistency: anyMatch ? 100 : 0,
    diligence: overall,
    applicableCount: applicable,
  };
}

/**
 * Reads a stored `commitments_status` entry written by ANY of the old writers:
 *  - current:  { target, actual, unit, completion_pct, status }
 *  - legacy python tracker: { achieved, target, unit, completed }
 */
export function normalizeCommitmentStatus(raw: unknown): CommitmentDayStatus | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  if ('completion_pct' in r || 'status' in r) {
    return raw as CommitmentDayStatus;
  }

  if ('achieved' in r || 'completed' in r) {
    const target = (r.target ?? 'complete') as number | 'complete';
    const achieved = Number(r.achieved ?? 0);
    const unit = (r.unit ?? null) as CommitmentDayStatus['unit'];
    const completed = Boolean(r.completed);
    if (target === 'complete' || unit === null || typeof target !== 'number' || target <= 0) {
      return {
        target: 'complete',
        actual: completed || achieved > 0 ? 'yes' : 'no',
        unit: null,
        completion_pct: completed || achieved > 0 ? 100 : 0,
        status: completed || achieved > 0 ? 'complete' : 'not_started',
      };
    }
    const pct = Math.min((achieved / target) * 100, 100);
    return {
      target,
      actual: achieved,
      unit,
      completion_pct: Math.round(pct),
      status: statusFor(completed ? 100 : pct),
    };
  }
  return null;
}
