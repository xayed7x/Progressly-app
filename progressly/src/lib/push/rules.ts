/**
 * Pure notification rules: when we may notify someone, and what counts as "worth a nudge".
 * No I/O here, so every rule is unit-tested.
 */
export type PushType = 'buddy_live' | 'buddy_joined' | 'evening_reminder' | 'forgotten_timer' | 'weekly_result' | 'morning_plan';

export const PUSH_TYPES: readonly PushType[] = ['buddy_live', 'buddy_joined', 'evening_reminder', 'forgotten_timer', 'weekly_result', 'morning_plan'];

/** No notifications between 23:00 and 07:00 in the RECEIVER's timezone. */
export const QUIET_START_HOUR = 23;
export const QUIET_END_HOUR = 7;
/** At most this many notifications per user per local day (all types together). */
export const MAX_PER_DAY = 3;
/** "Buddy started studying": at most 1 per buddy per 3 hours. */
export const BUDDY_LIVE_COOLDOWN_MS = 3 * 3600 * 1000;
/** A timer running longer than this gets a "forgot to stop it?" nudge. */
export const FORGOTTEN_AFTER_MS = 3 * 3600 * 1000;
/** ...but a timer older than this is stale, not forgotten-today. */
export const FORGOTTEN_MAX_MS = 16 * 3600 * 1000;
/** The evening reminder fires when the local time is in [reminder time, reminder time + this). */
export const EVENING_WINDOW_MINUTES = 30;
/** Remind only when less than this share of the day's target is done. */
export const EVENING_BELOW_RATIO = 0.5;

export interface PushPrefs {
  enabled: boolean;
  buddy_live: boolean;
  buddy_joined: boolean;
  evening_reminder: boolean;
  forgotten_timer: boolean;
  /** Friday-night "Week result" (needs at least one buddy). */
  weekly_result: boolean;
  /** Morning plan: opt-in, OFF by default. */
  morning_plan: boolean;
  /** "HH:MM" in the user's timezone. */
  evening_time: string;
  /** When the morning plan arrives ("HH:MM", never before the end of quiet hours). */
  morning_time: string;
}

export const DEFAULT_PREFS: PushPrefs = {
  enabled: true,
  buddy_live: true,
  buddy_joined: true,
  evening_reminder: true,
  forgotten_timer: true,
  weekly_result: true,
  morning_plan: false,
  evening_time: '19:00',
  morning_time: '07:30',
};

/** The user's local calendar date ("YYYY-MM-DD") and minutes since local midnight. */
export function localParts(now: Date, timeZone: string): { dateKey: string; minutes: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
  } catch {
    return localParts(now, 'UTC');
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0';
  return {
    dateKey: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

export function isQuietHours(now: Date, timeZone: string): boolean {
  const hour = Math.floor(localParts(now, timeZone).minutes / 60);
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

export function parseClock(value: string): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export type BlockReason = 'disabled' | 'type_off' | 'quiet_hours' | 'daily_cap' | 'cooldown';

export function canNotify(input: {
  type: PushType;
  prefs: PushPrefs;
  now: Date;
  timeZone: string;
  /** Notifications already sent today (receiver's local day). */
  sentToday: number;
  /** When the same (type, ref) was last sent to this user, if ever. */
  lastRefAt?: Date | null;
}): { ok: true } | { ok: false; reason: BlockReason } {
  if (!input.prefs.enabled) return { ok: false, reason: 'disabled' };
  if (!input.prefs[input.type]) return { ok: false, reason: 'type_off' };
  if (isQuietHours(input.now, input.timeZone)) return { ok: false, reason: 'quiet_hours' };
  if (input.sentToday >= MAX_PER_DAY) return { ok: false, reason: 'daily_cap' };
  if (
    input.type === 'buddy_live' &&
    input.lastRefAt &&
    input.now.getTime() - input.lastRefAt.getTime() < BUDDY_LIVE_COOLDOWN_MS
  ) {
    return { ok: false, reason: 'cooldown' };
  }
  return { ok: true };
}

export type EveningSkip = 'no_target' | 'bad_time' | 'outside_window' | 'above_threshold';

/** Why the evening reminder is (not) due. `null` = due. Pure, so the cron can log the reason. */
export function eveningSkipReason(input: {
  now: Date;
  timeZone: string;
  eveningTime: string;
  studiedMinutes: number;
  targetMinutes: number;
}): EveningSkip | null {
  if (input.targetMinutes <= 0) return 'no_target';
  const at = parseClock(input.eveningTime);
  if (at === null) return 'bad_time';
  const { minutes } = localParts(input.now, input.timeZone);
  if (minutes < at || minutes >= at + EVENING_WINDOW_MINUTES) return 'outside_window';
  if (input.studiedMinutes >= input.targetMinutes * EVENING_BELOW_RATIO) return 'above_threshold';
  return null;
}

/** Evening reminder: inside the reminder window AND today's studied time is below 50% of the target. */
export function shouldSendEvening(input: Parameters<typeof eveningSkipReason>[0]): boolean {
  return eveningSkipReason(input) === null;
}

export type ForgottenSkip = 'no_timer' | 'too_short' | 'too_old';

export function forgottenSkipReason(timerStart: Date | null, now: Date): ForgottenSkip | null {
  if (!timerStart || Number.isNaN(timerStart.getTime())) return 'no_timer';
  const running = now.getTime() - timerStart.getTime();
  if (running < FORGOTTEN_AFTER_MS) return 'too_short';
  if (running > FORGOTTEN_MAX_MS) return 'too_old';
  return null;
}

/** Forgotten timer: running for 3 hours or more (but not absurdly long). */
export function shouldSendForgotten(timerStart: Date | null, now: Date): boolean {
  return forgottenSkipReason(timerStart, now) === null;
}

/** The week result goes out on the last evening of the ranking week, 20:00 to 22:59 local (before quiet hours). */
export const WEEKLY_FROM_HOUR = 20;
export const WEEKLY_TO_HOUR = 23;

export type WeeklySkip = 'no_buddies' | 'not_last_day' | 'outside_window';

/** Why the week result is (not) due. `weekFrom` is the first day of the ranking week (YYYY-MM-DD). */
export function weeklySkipReason(input: { now: Date; timeZone: string; weekFrom: string; people: number }): WeeklySkip | null {
  if (input.people < 2) return 'no_buddies';
  const { dateKey, minutes } = localParts(input.now, input.timeZone);
  const days = Math.round((Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${input.weekFrom}T00:00:00Z`)) / 86_400_000);
  if (days !== 6) return 'not_last_day';
  if (minutes < WEEKLY_FROM_HOUR * 60 || minutes >= WEEKLY_TO_HOUR * 60) return 'outside_window';
  return null;
}

export type MorningSkip = 'bad_time' | 'outside_window';

/** The morning plan is due in [morning time, +30 min) and never inside quiet hours. */
export function morningSkipReason(input: { now: Date; timeZone: string; morningTime: string }): MorningSkip | null {
  const at = parseClock(input.morningTime);
  if (at === null) return 'bad_time';
  const { minutes } = localParts(input.now, input.timeZone);
  if (minutes < at || minutes >= at + 30) return 'outside_window';
  return null;
}
