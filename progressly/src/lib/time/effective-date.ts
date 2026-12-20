/**
 * "Wake-up to wake-up" day logic.
 *
 * A user's *effective date* is the day they are currently living, which differs
 * from the calendar date late at night: a user who is still up at 00:30 is still
 * in yesterday's day until they sleep (and wake) or press "End my day".
 *
 * Rules (PRODUCT DECISIONS, see MIGRATION_PLAN.md):
 *  1. A "night sleep" is an activity in a category named "Sleep" that lasts
 *     >= 2 h and ends between 04:00 and 12:00. Logged under effective date D it
 *     closes day D; day D+1 begins at the moment it ends.
 *  2. With no such sleep, the new calendar date only starts at ROLLOVER_HOUR
 *     (local 12:00) - unless something is already logged for the new date.
 *  3. A manual "End my day" (valid for 48 h) moves the effective date forward,
 *     never backward, and never past the user's calendar today.
 */
import {
  addDays,
  minutesOfDayInTimeZone,
  timeToMinutes,
  todayInTimeZone,
  durationMinutes,
} from './index';

export const ROLLOVER_HOUR = 12;
export const NIGHT_SLEEP_MIN_MINUTES = 120;
export const NIGHT_SLEEP_END_FROM_HOUR = 4;
export const NIGHT_SLEEP_END_BEFORE_HOUR = 12;
export const MANUAL_END_DAY_VALID_HOURS = 48;

export interface EffectiveDateActivity {
  effective_date: string | null;
  start_time: string;
  end_time: string;
  category_id: number | null;
}

export interface ManualEndDay {
  /** The effective date the user advanced to. */
  date: string;
  /** When they pressed the button. */
  endedAt: Date;
}

export interface EffectiveDateInput {
  now: Date;
  timeZone: string;
  /** ids of categories named "sleep" (case-insensitive) */
  sleepCategoryIds: number[];
  /** recent activities (at least the last 3 effective dates) */
  activities: EffectiveDateActivity[];
  manualEndDay?: ManualEndDay | null;
}

export interface EffectiveDateResult {
  /** The user's calendar date in their timezone. */
  today: string;
  /** The day they are currently living (<= today). */
  effectiveDate: string;
  reason: 'rollover' | 'night-sleep' | 'activity' | 'manual-end-day';
}

export function isNightSleep(
  a: Pick<EffectiveDateActivity, 'start_time' | 'end_time'>
): boolean {
  const endHour = Math.floor(timeToMinutes(a.end_time) / 60);
  return (
    endHour >= NIGHT_SLEEP_END_FROM_HOUR &&
    endHour < NIGHT_SLEEP_END_BEFORE_HOUR &&
    durationMinutes(a.start_time, a.end_time) >= NIGHT_SLEEP_MIN_MINUTES
  );
}

export function computeEffectiveDate(input: EffectiveDateInput): EffectiveDateResult {
  const { now, timeZone, sleepCategoryIds, activities, manualEndDay } = input;
  const today = todayInTimeZone(timeZone, now);
  const nowMinutes = minutesOfDayInTimeZone(timeZone, now);

  // Baseline: before 12:00 with nothing newer, we are still in yesterday.
  let effective = nowMinutes >= ROLLOVER_HOUR * 60 ? today : addDays(today, -1);
  let reason: EffectiveDateResult['reason'] = 'rollover';

  const consider = (date: string, why: EffectiveDateResult['reason']) => {
    if (date > today) return; // never in the future
    if (date > effective) {
      effective = date;
      reason = why;
    }
  };

  for (const a of activities) {
    if (!a.effective_date) continue;

    // Anything already logged for a date means the user is at least in that date.
    consider(a.effective_date, 'activity');

    // A finished night sleep logged under D starts day D+1 when it ended.
    if (a.category_id !== null && sleepCategoryIds.includes(a.category_id) && isNightSleep(a)) {
      const wakeDate = addDays(a.effective_date, 1);
      const endMinutes = timeToMinutes(a.end_time);
      const hasEnded = wakeDate < today || (wakeDate === today && nowMinutes >= endMinutes);
      if (hasEnded) consider(wakeDate, 'night-sleep');
    }
  }

  if (manualEndDay) {
    const ageHours = (now.getTime() - manualEndDay.endedAt.getTime()) / 3_600_000;
    if (ageHours >= 0 && ageHours < MANUAL_END_DAY_VALID_HOURS) {
      consider(manualEndDay.date, 'manual-end-day');
    }
  }

  return { today, effectiveDate: effective, reason };
}
