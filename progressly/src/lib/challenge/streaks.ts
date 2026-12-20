/**
 * Streak + cumulative-rate logic. Calendar-day based:
 * a day with NO metrics row is a MISS (it breaks the streak).
 */
import { addDays, dateRange, diffDays } from '@/lib/time';

export interface MetricsPoint {
  date: string;
  overall_completion_pct: number | null;
  consistency_score?: number | null;
  diligence_score?: number | null;
}

export const DEFAULT_SUCCESS_THRESHOLD = 70;

export function isSuccessDay(point: MetricsPoint | undefined, threshold: number): boolean {
  return !!point && Number(point.overall_completion_pct ?? 0) >= threshold;
}

function byDate(points: MetricsPoint[]): Map<string, MetricsPoint> {
  return new Map(points.map((p) => [p.date, p]));
}

/**
 * Consecutive successful calendar days ending at `asOf`.
 * `asOf` itself is "in progress" while the day is still being lived, so when it
 * is not (yet) a success the count starts from the day before instead of
 * resetting to 0.
 */
export function currentStreak(
  points: MetricsPoint[],
  threshold: number,
  asOf: string,
  { forgiveToday = true }: { forgiveToday?: boolean } = {}
): number {
  const map = byDate(points);
  let cursor = asOf;
  if (forgiveToday && !isSuccessDay(map.get(cursor), threshold)) {
    cursor = addDays(cursor, -1);
  }
  let streak = 0;
  while (isSuccessDay(map.get(cursor), threshold)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Longest run of consecutive successful calendar days between `start` and `end`. */
export function longestStreak(
  points: MetricsPoint[],
  threshold: number,
  start: string,
  end: string
): number {
  if (diffDays(start, end) < 0) return 0;
  const map = byDate(points);
  let best = 0;
  let run = 0;
  for (const d of dateRange(start, end)) {
    if (isSuccessDay(map.get(d), threshold)) {
      run++;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
  }
  return best;
}

export interface DerivedDayFields {
  date: string;
  cumulative_consistency_rate: number;
  cumulative_diligence_rate: number;
  consecutive_completion_streak: number;
  days_since_last_miss: number;
  is_recovery_day: boolean;
}

/**
 * Cumulative/streak columns for every day that HAS a row, computed over ALL
 * calendar days since `start` (missing days count as 0% / not consistent).
 */
export function deriveDayFields(
  points: MetricsPoint[],
  threshold: number,
  start: string
): DerivedDayFields[] {
  const map = byDate(points);
  const dates = [...map.keys()].sort();
  if (dates.length === 0) return [];

  const out: DerivedDayFields[] = [];
  let consistentDays = 0;
  let diligenceSum = 0;
  let streak = 0;
  let sinceMiss = 0;
  let prevWasSuccess = true; // day 0 does not count as a miss
  const last = dates[dates.length - 1];

  for (const d of dateRange(start, last)) {
    const p = map.get(d);
    const success = isSuccessDay(p, threshold);
    if (p && Number(p.consistency_score ?? 0) > 0) consistentDays++;
    diligenceSum += Number(p?.diligence_score ?? p?.overall_completion_pct ?? 0);
    streak = success ? streak + 1 : 0;
    sinceMiss = success ? sinceMiss + 1 : 0;
    const dayNumber = diffDays(start, d) + 1;

    if (p) {
      out.push({
        date: d,
        cumulative_consistency_rate: Math.round((consistentDays / dayNumber) * 1000) / 10,
        cumulative_diligence_rate: Math.round((diligenceSum / dayNumber) * 10) / 10,
        consecutive_completion_streak: streak,
        days_since_last_miss: sinceMiss,
        is_recovery_day: success && !prevWasSuccess && d !== start,
      });
    }
    prevWasSuccess = success;
  }
  return out;
}
