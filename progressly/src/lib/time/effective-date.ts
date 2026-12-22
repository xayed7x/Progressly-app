/**
 * The study day.
 *
 * A user's *effective date* is the day they are currently studying in. It differs from the
 * calendar date for the first hours after midnight: the study day starts at `day_start_hour`
 * local time (default 04:00), so a session at 01:30 still belongs to yesterday's day.
 *
 * Rules (PRODUCT DECISIONS):
 *  1. effective date = the local date of (now - day_start_hour).
 *  2. A manual "End day" (valid for 48 h) moves the effective date forward, never backward,
 *     and never further than tomorrow's calendar date (you may end the evening early).
 *  Nothing else (no sleep detection, no logged activity) can change the day.
 */
import { addDays, todayInTimeZone } from './index';

export const DEFAULT_DAY_START_HOUR = 4;
export const MAX_DAY_START_HOUR = 12;
export const MANUAL_END_DAY_VALID_HOURS = 48;

export interface ManualEndDay {
  /** The effective date the user advanced to. */
  date: string;
  /** When they pressed the button. */
  endedAt: Date;
}

export interface EffectiveDateInput {
  now: Date;
  timeZone: string;
  /** Local hour the study day starts (0-12). Default 4. */
  dayStartHour?: number | null;
  manualEndDay?: ManualEndDay | null;
}

export interface EffectiveDateResult {
  /** The user's calendar date in their timezone. */
  today: string;
  /** The day they are currently living (<= today + 1 only after a manual End day). */
  effectiveDate: string;
  reason: 'day-start' | 'manual-end-day';
}

export function clampDayStartHour(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_DAY_START_HOUR;
  return Math.min(MAX_DAY_START_HOUR, Math.max(0, Math.trunc(n)));
}

/** The study day a given instant belongs to (ignores manual End day). */
export function studyDayOf(instant: Date, timeZone: string, dayStartHour?: number | null): string {
  const shifted = new Date(instant.getTime() - clampDayStartHour(dayStartHour ?? DEFAULT_DAY_START_HOUR) * 3_600_000);
  return todayInTimeZone(timeZone, shifted);
}

export function computeEffectiveDate(input: EffectiveDateInput): EffectiveDateResult {
  const { now, timeZone, manualEndDay } = input;
  const today = todayInTimeZone(timeZone, now);
  let effective = studyDayOf(now, timeZone, input.dayStartHour);
  let reason: EffectiveDateResult['reason'] = 'day-start';

  if (manualEndDay) {
    const ageHours = (now.getTime() - manualEndDay.endedAt.getTime()) / 3_600_000;
    if (ageHours >= 0 && ageHours < MANUAL_END_DAY_VALID_HOURS && manualEndDay.date <= addDays(today, 1) && manualEndDay.date > effective) {
      effective = manualEndDay.date;
      reason = 'manual-end-day';
    }
  }
  return { today, effectiveDate: effective, reason };
}
