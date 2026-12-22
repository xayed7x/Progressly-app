import 'server-only';
import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { safeTimeZone, isValidTimeZone, DEFAULT_WEEK_START_DAY } from '@/lib/time';
import { clampDayStartHour, DEFAULT_DAY_START_HOUR } from '@/lib/time/effective-date';
import { ApiError, unauthorized } from './errors';

export { TIMEZONE_COOKIE_NAME as TIMEZONE_COOKIE } from '@/lib/time/constants';
import { TIMEZONE_COOKIE_NAME } from '@/lib/time/constants';

/** Everything a server function needs: who is asking, in what timezone, and when. */
export interface Ctx {
  /** Carries the user's session -> Row Level Security applies to every query. */
  supabase: SupabaseClient;
  userId: string;
  /** IANA timezone of the user (never the server's). */
  timeZone: string;
  /** Local hour (0-12) the study day starts. Default 4. */
  dayStartHour: number;
  /** First day of the study week (0 = Sunday ... 6 = Saturday). Default Saturday. */
  weekStartDay: number;
  /** Injected clock (tests pass a fixed instant). */
  now: Date;
}

/**
 * Resolves the signed-in user. Returns null when signed out.
 * Timezone precedence: browser cookie (freshest) -> stored user_settings -> UTC.
 */
export async function getContext(): Promise<Ctx | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const cookieStore = await cookies();
  const cookieTz = cookieStore.get(TIMEZONE_COOKIE_NAME)?.value;
  const settings = await loadUserSettings(supabase, user.id);
  const timeZone = isValidTimeZone(cookieTz) ? cookieTz : safeTimeZone(settings.timezone);

  return { supabase, userId: user.id, timeZone, dayStartHour: settings.dayStartHour, weekStartDay: settings.weekStartDay, now: new Date() };
}

/** timezone + day_start_hour + week_start_day in one query. Falls back to defaults if migration 008 is not applied yet. */
async function loadUserSettings(
  supabase: SupabaseClient,
  userId: string
): Promise<{ timezone: string | null; dayStartHour: number; weekStartDay: number }> {
  const full = await supabase
    .from('user_settings')
    .select('timezone, day_start_hour, week_start_day')
    .eq('user_id', userId)
    .maybeSingle();
  if (!full.error) {
    const ws = Number(full.data?.week_start_day ?? DEFAULT_WEEK_START_DAY);
    return {
      timezone: (full.data?.timezone as string | undefined) ?? null,
      dayStartHour: clampDayStartHour(full.data?.day_start_hour ?? DEFAULT_DAY_START_HOUR),
      weekStartDay: Number.isInteger(ws) && ws >= 0 && ws <= 6 ? ws : DEFAULT_WEEK_START_DAY,
    };
  }
  const basic = await supabase.from('user_settings').select('timezone').eq('user_id', userId).maybeSingle();
  return {
    timezone: (basic.data?.timezone as string | undefined) ?? null,
    dayStartHour: DEFAULT_DAY_START_HOUR,
    weekStartDay: DEFAULT_WEEK_START_DAY,
  };
}

export async function requireContext(): Promise<Ctx> {
  const ctx = await getContext();
  if (!ctx) throw unauthorized();
  return ctx;
}

export { ApiError };
