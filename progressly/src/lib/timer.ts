/**
 * Pure rules for stopping a study timer. The server runs these (never the browser), so two devices,
 * a day boundary or a forgotten timer cannot produce a wrong or duplicate session.
 */
import { formatInTimeZone } from 'date-fns-tz';
import { safeTimeZone } from '@/lib/time';
import { computeEffectiveDate, type ManualEndDay } from '@/lib/time/effective-date';

/** Anything shorter is not saved (it would round to 0 or collide in the same wall-clock minute). */
export const MIN_SESSION_SECONDS = 60;
/** A timer older than this was forgotten: it is not saved as a session and no longer blocks a new one. */
export const MAX_SESSION_HOURS = 16;

export type StopPlan =
  | { kind: 'discard'; reason: 'too_short' | 'too_long' | 'bad_start' }
  | {
      kind: 'log';
      minutes: number;
      /** Wall-clock times in the user's timezone, `HH:mm:00`. start + minutes = end exactly. */
      start_time: string;
      end_time: string;
      /** The study day the session STARTED in. */
      effective_date: string;
    };

export function isStaleTimer(startIso: string, now: Date): boolean {
  const start = Date.parse(startIso);
  return Number.isNaN(start) || now.getTime() - start > MAX_SESSION_HOURS * 3_600_000;
}

export function planStop(input: {
  startIso: string;
  now: Date;
  timeZone: string;
  dayStartHour: number;
  manualEndDay?: ManualEndDay | null;
}): StopPlan {
  const startMs = Date.parse(input.startIso);
  if (Number.isNaN(startMs)) return { kind: 'discard', reason: 'bad_start' };
  const elapsedSec = (input.now.getTime() - startMs) / 1000;
  if (elapsedSec < MIN_SESSION_SECONDS) return { kind: 'discard', reason: 'too_short' };
  if (elapsedSec > MAX_SESSION_HOURS * 3600) return { kind: 'discard', reason: 'too_long' };

  const tz = safeTimeZone(input.timeZone);
  const minutes = Math.max(1, Math.round(elapsedSec / 60));
  const startMinuteMs = Math.floor(startMs / 60_000) * 60_000;
  const wall = (ms: number) => formatInTimeZone(new Date(ms), tz, 'HH:mm:00');
  const { effectiveDate } = computeEffectiveDate({
    now: new Date(startMs),
    timeZone: tz,
    dayStartHour: input.dayStartHour,
    manualEndDay: input.manualEndDay,
  });
  return {
    kind: 'log',
    minutes,
    start_time: wall(startMinuteMs),
    end_time: wall(startMinuteMs + minutes * 60_000),
    effective_date: effectiveDate,
  };
}
