/**
 * Date/time helpers. RULES:
 *  - "Today" for a user is ALWAYS derived from their IANA timezone, never from
 *    the server clock and never from `toISOString().split('T')[0]` (that is UTC).
 *  - Calendar dates travel as plain `YYYY-MM-DD` strings. Arithmetic on them is
 *    pure calendar math (done in UTC so DST/timezones cannot shift it).
 *  - Wall-clock times travel as `HH:mm` or `HH:mm:ss` strings.
 */
import { formatInTimeZone } from 'date-fns-tz';

export const DEFAULT_TIMEZONE = 'UTC';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Returns `tz` if it is a valid IANA zone, otherwise UTC. */
export function safeTimeZone(tz: unknown): string {
  return isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
}

export function isValidDateStr(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isValidTimeStr(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value);
}

function toUtcMs(dateStr: string): number {
  const m = DATE_RE.exec(dateStr);
  if (!m) throw new Error(`Invalid date string: ${dateStr}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** The user's calendar date (`YYYY-MM-DD`) at instant `now` in `timeZone`. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  return formatInTimeZone(now, safeTimeZone(timeZone), 'yyyy-MM-dd');
}

/** Minutes since local midnight (0-1439) at instant `now` in `timeZone`. */
export function minutesOfDayInTimeZone(timeZone: string, now: Date = new Date()): number {
  const hhmm = formatInTimeZone(now, safeTimeZone(timeZone), 'HH:mm');
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function addDays(dateStr: string, days: number): string {
  return new Date(toUtcMs(dateStr) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to` (negative if `to` is earlier). */
export function diffDays(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86_400_000);
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekdayIndex(dateStr: string): number {
  return new Date(toUtcMs(dateStr)).getUTCDay();
}

const WEEKDAY_NAMES = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
] as const;

export function weekdayName(dateStr: string): string {
  return WEEKDAY_NAMES[weekdayIndex(dateStr)];
}

/** Default first day of the study week: Saturday (Saturday to Friday). */
export const DEFAULT_WEEK_START_DAY = 6;

/** The first day (YYYY-MM-DD) of the week that contains `dateStr`; `startDay` 0 = Sunday ... 6 = Saturday. */
export function startOfWeek(dateStr: string, startDay: number = DEFAULT_WEEK_START_DAY): string {
  const sd = ((Math.trunc(startDay) % 7) + 7) % 7;
  const back = (weekdayIndex(dateStr) - sd + 7) % 7;
  return addDays(dateStr, -back);
}

/** Every calendar date from `start` to `end` inclusive. */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  const n = diffDays(start, end);
  for (let i = 0; i <= n; i++) out.push(addDays(start, i));
  return out;
}

/** `HH:mm[:ss]` -> minutes since midnight. */
export function timeToMinutes(time: string): number {
  const m = TIME_RE.exec(time);
  if (!m) throw new Error(`Invalid time string: ${time}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Minutes between two wall-clock times. If `end` is earlier than `start` the
 * activity crossed midnight (23:00 -> 07:00 = 480). Equal times = 0.
 */
export function durationMinutes(start: string, end: string): number {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  return e >= s ? e - s : 24 * 60 - s + e;
}

/** Normalises `HH:mm` to `HH:mm:ss` (what Postgres `time` returns). */
export function normalizeTime(time: string): string {
  return time.length === 5 ? `${time}:00` : time;
}
